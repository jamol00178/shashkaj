const BOARD_SIZE = 8;
const WHITE = 'w';
const BLACK = 'b';
const ALL_DIRS = [
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1],
];

function isInside(r, c) {
  return r >= 0 && r < BOARD_SIZE && c >= 0 && c < BOARD_SIZE;
}

function isDarkSquare(r, c) {
  return (r + c) % 2 === 1;
}

function opponentOf(color) {
  return color === WHITE ? BLACK : WHITE;
}

function promotionRowOf(color) {
  return color === WHITE ? 0 : BOARD_SIZE - 1;
}

function createInitialBoard() {
  const board = Array.from({ length: BOARD_SIZE }, () =>
    Array(BOARD_SIZE).fill(null)
  );

  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (isDarkSquare(r, c)) {
        board[r][c] = { color: BLACK, isKing: false };
      }
    }
  }

  for (let r = 5; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (isDarkSquare(r, c)) {
        board[r][c] = { color: WHITE, isKing: false };
      }
    }
  }

  return board;
}

function cloneBoard(board) {
  return board.map((row) =>
    row.map((cell) => (cell ? { color: cell.color, isKing: cell.isKing } : null))
  );
}

function posKey(r, c) {
  return `${r},${c}`;
}

/**
 * Bir donadan boshlanadigan barcha ko'p karrali urish (multi-capture) zanjirlarini topadi.
 * Rus shashkasi qoidasi:
 * - Oddiy tosh oldinga ham, orqaga ham ura oladi.
 * - Urish paytida oxirgi qatorga yetsa, darhol damkaga aylanadi va damka sifatida urishni davom ettiradi.
 * - Urilgan toshlar yurish tugaguncha taxtada qoladi (qayta urilmasligi uchun).
 */
function findCaptureSequences(
  board,
  startR,
  startC,
  r,
  c,
  color,
  isKing,
  capturedList,
  capturedSet,
  path,
  promotedInTurn
) {
  const enemy = opponentOf(color);
  const promoRow = promotionRowOf(color);
  const completedMoves = [];

  if (!isKing) {
    for (const [dr, dc] of ALL_DIRS) {
      const midR = r + dr;
      const midC = c + dc;
      const landR = r + 2 * dr;
      const landC = c + 2 * dc;

      if (!isInside(landR, landC)) continue;

      const midPiece = board[midR][midC];
      const midKey = posKey(midR, midC);

      if (
        midPiece &&
        midPiece.color === enemy &&
        !capturedSet.has(midKey) &&
        board[landR][landC] === null
      ) {
        const nextIsKing = landR === promoRow;
        const nextPromoted = promotedInTurn || nextIsKing;
        const nextCapturedList = [...capturedList, { r: midR, c: midC }];
        const nextCapturedSet = new Set(capturedSet);
        nextCapturedSet.add(midKey);
        const nextPath = [...path, { r: landR, c: landC }];

        const continuations = findCaptureSequences(
          board,
          startR,
          startC,
          landR,
          landC,
          color,
          nextIsKing,
          nextCapturedList,
          nextCapturedSet,
          nextPath,
          nextPromoted
        );

        if (continuations.length > 0) {
          completedMoves.push(...continuations);
        } else {
          completedMoves.push({
            from: { r: startR, c: startC },
            to: { r: landR, c: landC },
            path: nextPath,
            captures: nextCapturedList,
            promoted: nextPromoted,
          });
        }
      }
    }
  } else {
    // Damka (uchuvchi damka) bilan urish
    for (const [dr, dc] of ALL_DIRS) {
      let curR = r + dr;
      let curC = c + dc;

      while (isInside(curR, curC) && board[curR][curC] === null) {
        curR += dr;
        curC += dc;
      }

      if (!isInside(curR, curC)) continue;

      const targetPiece = board[curR][curC];
      const targetKey = posKey(curR, curC);

      if (
        !targetPiece ||
        targetPiece.color !== enemy ||
        capturedSet.has(targetKey)
      ) {
        continue;
      }

      // Raqib toshidan keyingi bo'sh kataklarni tekshirish
      const nextCapturedList = [...capturedList, { r: curR, c: curC }];
      const nextCapturedSet = new Set(capturedSet);
      nextCapturedSet.add(targetKey);

      const landingOptions = [];
      let landR = curR + dr;
      let landC = curC + dc;

      while (isInside(landR, landC) && board[landR][landC] === null) {
        const nextPath = [...path, { r: landR, c: landC }];
        const continuations = findCaptureSequences(
          board,
          startR,
          startC,
          landR,
          landC,
          color,
          true,
          nextCapturedList,
          nextCapturedSet,
          nextPath,
          promotedInTurn
        );
        landingOptions.push({ landR, landC, nextPath, continuations });
        landR += dr;
        landC += dc;
      }

      const hasAnyContinuation = landingOptions.some(
        (opt) => opt.continuations.length > 0
      );

      for (const opt of landingOptions) {
        if (hasAnyContinuation) {
          if (opt.continuations.length > 0) {
            completedMoves.push(...opt.continuations);
          }
        } else {
          completedMoves.push({
            from: { r: startR, c: startC },
            to: { r: opt.landR, c: opt.landC },
            path: opt.nextPath,
            captures: nextCapturedList,
            promoted: promotedInTurn,
          });
        }
      }
    }
  }

  return completedMoves;
}

function getSimpleMovesForPiece(board, r, c, piece) {
  const moves = [];
  const promoRow = promotionRowOf(piece.color);

  if (!piece.isKing) {
    const forwardDr = piece.color === WHITE ? -1 : 1;
    for (const dc of [-1, 1]) {
      const nr = r + forwardDr;
      const nc = c + dc;
      if (isInside(nr, nc) && board[nr][nc] === null) {
        moves.push({
          from: { r, c },
          to: { r: nr, c: nc },
          path: [{ r: nr, c: nc }],
          captures: [],
          promoted: nr === promoRow,
        });
      }
    }
  } else {
    for (const [dr, dc] of ALL_DIRS) {
      let nr = r + dr;
      let nc = c + dc;
      while (isInside(nr, nc) && board[nr][nc] === null) {
        moves.push({
          from: { r, c },
          to: { r: nr, c: nc },
          path: [{ r: nr, c: nc }],
          captures: [],
          promoted: false,
        });
        nr += dr;
        nc += dc;
      }
    }
  }

  return moves;
}

/**
 * Joriy o'yinchi uchun barcha qonuniy yurishlarni qaytaradi.
 * Agar kamida bitta urish mavjud bo'lsa, faqat urish yurishlari qaytariladi (majburiy urish).
 */
function getLegalMoves(board, turn) {
  const captureMoves = [];
  const simpleMoves = [];

  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const piece = board[r][c];
      if (!piece || piece.color !== turn) continue;

      const pieceCaptures = findCaptureSequences(
        board,
        r,
        c,
        r,
        c,
        piece.color,
        piece.isKing,
        [],
        new Set(),
        [],
        false
      );

      if (pieceCaptures.length > 0) {
        captureMoves.push(...pieceCaptures);
      } else if (captureMoves.length === 0) {
        simpleMoves.push(...getSimpleMovesForPiece(board, r, c, piece));
      }
    }
  }

  return captureMoves.length > 0 ? captureMoves : simpleMoves;
}

function samePos(a, b) {
  return a && b && a.r === b.r && a.c === b.c;
}

function matchLegalMove(legalMoves, moveInput) {
  if (!moveInput || !moveInput.from || !moveInput.to) return null;

  const candidates = legalMoves.filter(
    (m) => samePos(m.from, moveInput.from) && samePos(m.to, moveInput.to)
  );

  if (candidates.length === 0) return null;

  if (Array.isArray(moveInput.path) && moveInput.path.length > 0) {
    const exact = candidates.find(
      (m) =>
        m.path.length === moveInput.path.length &&
        m.path.every((step, idx) => samePos(step, moveInput.path[idx]))
    );
    if (exact) return exact;
  }

  return candidates[0];
}

function countPieces(board) {
  let white = 0;
  let black = 0;
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const piece = board[r][c];
      if (!piece) continue;
      if (piece.color === WHITE) white++;
      else black++;
    }
  }
  return { white, black };
}

function checkGameOver(board, nextTurn, noProgressCount = 0) {
  const counts = countPieces(board);

  if (counts.white === 0) {
    return { isOver: true, winner: 'black', reason: 'no_pieces' };
  }
  if (counts.black === 0) {
    return { isOver: true, winner: 'white', reason: 'no_pieces' };
  }

  const nextLegalMoves = getLegalMoves(board, nextTurn);
  if (nextLegalMoves.length === 0) {
    return {
      isOver: true,
      winner: nextTurn === WHITE ? 'black' : 'white',
      reason: 'no_moves',
    };
  }

  if (noProgressCount >= 30) {
    return { isOver: true, winner: 'draw', reason: 'thirty_move_rule' };
  }

  return { isOver: false, winner: null, reason: null, nextLegalMoves };
}

/**
 * Yurishni taxtaga qo'llaydi va yangi holatni qaytaradi.
 */
function applyMove(board, legalMove, turn, noProgressCount = 0) {
  const nextBoard = cloneBoard(board);
  const movingPiece = nextBoard[legalMove.from.r][legalMove.from.c];

  if (!movingPiece) {
    throw new Error('Tanlangan katakda shashka toshi yo‘q');
  }

  const wasKing = movingPiece.isKing;
  nextBoard[legalMove.from.r][legalMove.from.c] = null;

  for (const cap of legalMove.captures) {
    nextBoard[cap.r][cap.c] = null;
  }

  nextBoard[legalMove.to.r][legalMove.to.c] = {
    color: movingPiece.color,
    isKing: movingPiece.isKing || legalMove.promoted,
  };

  const nextTurn = opponentOf(turn);
  const isProgress = !wasKing || legalMove.captures.length > 0;
  const nextNoProgressCount = isProgress ? 0 : noProgressCount + 1;

  const status = checkGameOver(nextBoard, nextTurn, nextNoProgressCount);

  return {
    board: nextBoard,
    nextTurn,
    noProgressCount: nextNoProgressCount,
    capturedCount: legalMove.captures.length,
    promoted: legalMove.promoted,
    ...status,
  };
}

module.exports = {
  BOARD_SIZE,
  WHITE,
  BLACK,
  createInitialBoard,
  cloneBoard,
  getLegalMoves,
  matchLegalMove,
  applyMove,
  checkGameOver,
  countPieces,
  opponentOf,
};
