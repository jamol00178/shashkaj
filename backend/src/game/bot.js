const {
  BOARD_SIZE,
  WHITE,
  BLACK,
  getLegalMoves,
  applyMove,
  opponentOf,
} = require('./russianDraughts');

const DIFFICULTY_DEPTH = {
  easy: 1,
  medium: 3,
  hard: 5,
};

function evaluateBoard(board, botColor) {
  const enemyColor = opponentOf(botColor);
  let score = 0;

  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const piece = board[r][c];
      if (!piece) continue;

      let value = piece.isKing ? 350 : 100;

      if (!piece.isKing) {
        // Oldinga siljish bonusi
        const advancement = piece.color === WHITE ? 7 - r : r;
        value += advancement * 8;

        // Orqa qator himoyasi
        const isBackRow =
          (piece.color === WHITE && r === 7) || (piece.color === BLACK && r === 0);
        if (isBackRow) value += 12;
      }

      // Markaz nazorati
      if (r >= 2 && r <= 5 && c >= 2 && c <= 5) {
        value += piece.isKing ? 18 : 10;
      }

      if (piece.color === botColor) {
        score += value;
      } else if (piece.color === enemyColor) {
        score -= value;
      }
    }
  }

  return score;
}

function orderMoves(moves) {
  return [...moves].sort((a, b) => {
    const scoreA = a.captures.length * 10 + (a.promoted ? 8 : 0);
    const scoreB = b.captures.length * 10 + (b.promoted ? 8 : 0);
    return scoreB - scoreA;
  });
}

function minimax(
  board,
  depth,
  alpha,
  beta,
  currentTurn,
  botColor,
  noProgressCount
) {
  const legalMoves = getLegalMoves(board, currentTurn);

  if (legalMoves.length === 0) {
    return currentTurn === botColor ? -100000 - depth : 100000 + depth;
  }

  if (noProgressCount >= 30) {
    return 0;
  }

  if (depth === 0) {
    return evaluateBoard(board, botColor);
  }

  const ordered = orderMoves(legalMoves);
  const maximizing = currentTurn === botColor;

  if (maximizing) {
    let maxEval = -Infinity;
    for (const move of ordered) {
      const result = applyMove(board, move, currentTurn, noProgressCount);
      let evalScore;
      if (result.isOver) {
        if (result.winner === 'draw') evalScore = 0;
        else {
          const winnerColor = result.winner === 'white' ? WHITE : BLACK;
          evalScore = winnerColor === botColor ? 100000 + depth : -100000 - depth;
        }
      } else {
        evalScore = minimax(
          result.board,
          depth - 1,
          alpha,
          beta,
          result.nextTurn,
          botColor,
          result.noProgressCount
        );
      }

      if (evalScore > maxEval) maxEval = evalScore;
      if (evalScore > alpha) alpha = evalScore;
      if (beta <= alpha) break;
    }
    return maxEval;
  } else {
    let minEval = Infinity;
    for (const move of ordered) {
      const result = applyMove(board, move, currentTurn, noProgressCount);
      let evalScore;
      if (result.isOver) {
        if (result.winner === 'draw') evalScore = 0;
        else {
          const winnerColor = result.winner === 'white' ? WHITE : BLACK;
          evalScore = winnerColor === botColor ? 100000 + depth : -100000 - depth;
        }
      } else {
        evalScore = minimax(
          result.board,
          depth - 1,
          alpha,
          beta,
          result.nextTurn,
          botColor,
          result.noProgressCount
        );
      }

      if (evalScore < minEval) minEval = evalScore;
      if (evalScore < beta) beta = evalScore;
      if (beta <= alpha) break;
    }
    return minEval;
  }
}

function chooseBotMove(
  board,
  botColor,
  difficulty = 'medium',
  noProgressCount = 0
) {
  const legalMoves = getLegalMoves(board, botColor);
  if (legalMoves.length === 0) return null;
  if (legalMoves.length === 1) return legalMoves[0];

  const normalizedDiff = DIFFICULTY_DEPTH[difficulty] ? difficulty : 'medium';

  if (normalizedDiff === 'easy') {
    const ordered = orderMoves(legalMoves);
    const poolSize = Math.min(ordered.length, 3);
    const idx = Math.floor(Math.random() * poolSize);
    return ordered[idx];
  }

  const depth = DIFFICULTY_DEPTH[normalizedDiff];
  const ordered = orderMoves(legalMoves);

  let bestScore = -Infinity;
  let bestMoves = [];

  for (const move of ordered) {
    const result = applyMove(board, move, botColor, noProgressCount);
    let score;
    if (result.isOver) {
      if (result.winner === 'draw') score = 0;
      else {
        const winnerColor = result.winner === 'white' ? WHITE : BLACK;
        score = winnerColor === botColor ? 100000 + depth : -100000 - depth;
      }
    } else {
      score = minimax(
        result.board,
        depth - 1,
        -Infinity,
        Infinity,
        result.nextTurn,
        botColor,
        result.noProgressCount
      );
    }

    if (score > bestScore) {
      bestScore = score;
      bestMoves = [move];
    } else if (score === bestScore) {
      bestMoves.push(move);
    }
  }

  return bestMoves[Math.floor(Math.random() * bestMoves.length)];
}

module.exports = {
  chooseBotMove,
};
