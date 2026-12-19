import React, { useEffect, useMemo, useState } from 'react';
import type {
  BoardMatrix,
  LegalMove,
  PieceColor,
  Position,
} from '../types/game';

interface BoardProps {
  board: BoardMatrix;
  turn: PieceColor;
  yourColor?: PieceColor;
  legalMoves: LegalMove[];
  lastMove: LegalMove | null;
  disabled?: boolean;
  onMove: (move: LegalMove) => void;
}

function samePos(a: Position | null | undefined, b: Position | null | undefined) {
  return Boolean(a && b && a.r === b.r && a.c === b.c);
}

export const Board: React.FC<BoardProps> = ({
  board,
  turn,
  yourColor,
  legalMoves,
  lastMove,
  disabled = false,
  onMove,
}) => {
  const [selectedFrom, setSelectedFrom] = useState<Position | null>(null);
  const [capturePath, setCapturePath] = useState<Position[]>([]);

  // Yangi yurish kelganda tanlovni tozalash
  useEffect(() => {
    setSelectedFrom(null);
    setCapturePath([]);
  }, [board, turn]);

  const isMyTurn = !disabled && (!yourColor || turn === yourColor);
  const flipped = yourColor === 'b';

  const hasMandatoryCapture = useMemo(
    () => legalMoves.some((m) => m.captures.length > 0),
    [legalMoves]
  );

  // Qaysi kataklardagi toshlar yura olishi mumkin
  const selectableKeys = useMemo(() => {
    const set = new Set<string>();
    if (!isMyTurn) return set;
    for (const m of legalMoves) {
      set.add(`${m.from.r},${m.from.c}`);
    }
    return set;
  }, [legalMoves, isMyTurn]);

  // Tanlangan tosh va joriy zanjirga mos keladigan yurishlar
  const matchingMoves = useMemo(() => {
    if (!selectedFrom || !isMyTurn) return [];
    return legalMoves.filter((m) => {
      if (!samePos(m.from, selectedFrom)) return false;
      if (capturePath.length > m.path.length) return false;
      return capturePath.every((step, idx) => samePos(step, m.path[idx]));
    });
  }, [legalMoves, selectedFrom, capturePath, isMyTurn]);

  // Keyingi bosish uchun ruxsat etilgan kataklar
  const nextTargetKeys = useMemo(() => {
    const map = new Map<string, LegalMove[]>();
    const stepIndex = capturePath.length;
    for (const m of matchingMoves) {
      const target = m.path[stepIndex];
      if (!target) continue;
      const key = `${target.r},${target.c}`;
      const list = map.get(key) || [];
      list.push(m);
      map.set(key, list);
    }
    return map;
  }, [matchingMoves, capturePath]);

  // Ko'p karrali urish jarayonida toshning vaqtinchalik ko'rinishi
  const activePiecePos =
    capturePath.length > 0
      ? capturePath[capturePath.length - 1]
      : selectedFrom;

  const capturedDuringChainKeys = useMemo(() => {
    const set = new Set<string>();
    if (capturePath.length === 0 || matchingMoves.length === 0) return set;
    const sample = matchingMoves[0];
    for (let i = 0; i < capturePath.length; i++) {
      const cap = sample.captures[i];
      if (cap) set.add(`${cap.r},${cap.c}`);
    }
    return set;
  }, [capturePath, matchingMoves]);

  function handleSquareClick(r: number, c: number) {
    if (!isMyTurn) return;

    const clickedPos: Position = { r, c };
    const key = `${r},${c}`;

    // 1. Agar ruxsat etilgan keyingi katak bosilsa
    const movesToTarget = nextTargetKeys.get(key);
    if (movesToTarget && movesToTarget.length > 0) {
      const nextPath = [...capturePath, clickedPos];
      // Shu nuqtada tugaydigan yurish bormi va davom etadigan yurishlar qolmaganmi?
      const finishedMove = movesToTarget.find(
        (m) => m.path.length === nextPath.length
      );
      const hasFurtherSteps = movesToTarget.some(
        (m) => m.path.length > nextPath.length
      );

      if (finishedMove && !hasFurtherSteps) {
        setSelectedFrom(null);
        setCapturePath([]);
        onMove(finishedMove);
        return;
      }

      // Ko'p karrali urish davom etmoqda
      setCapturePath(nextPath);
      return;
    }

    // 2. Agar o'zining yurishga haqli toshi bosilsa (zanjir boshlanmagan bo'lsa)
    if (selectableKeys.has(key)) {
      if (samePos(selectedFrom, clickedPos) && capturePath.length === 0) {
        setSelectedFrom(null);
        setCapturePath([]);
      } else {
        setSelectedFrom(clickedPos);
        setCapturePath([]);
      }
      return;
    }

    // 3. Bo'sh katakka bosilsa tanlovni bekor qilish
    setSelectedFrom(null);
    setCapturePath([]);
  }

  const rowIndices = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
  const colIndices = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
  const colLabels = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

  return (
    <div className="board-wrapper">
      {isMyTurn && hasMandatoryCapture && (
        <div className="capture-notice">
          Majburiy urish! Urish imkoniyati bor toshni tanlang.
        </div>
      )}

      <div className="board-grid" role="grid" aria-label="Rus shashkasi taxtasi">
        {rowIndices.map((r) =>
          colIndices.map((c) => {
            const isDark = (r + c) % 2 === 1;
            const key = `${r},${c}`;
            const isSelected = samePos(activePiecePos, { r, c });
            const isTarget = nextTargetKeys.has(key);
            const isSelectable = selectableKeys.has(key) && capturePath.length === 0;
            const isLastMoveSquare =
              lastMove &&
              (samePos(lastMove.from, { r, c }) || samePos(lastMove.to, { r, c }));

            // Toshni ko'rsatish (zanjir paytida asl joydan yashirib, joriy joyda ko'rsatish)
            let piece = board[r][c];
            if (capturePath.length > 0 && selectedFrom) {
              if (samePos(selectedFrom, { r, c })) {
                piece = null;
              } else if (samePos(activePiecePos, { r, c })) {
                const orig = board[selectedFrom.r][selectedFrom.c];
                if (orig) {
                  const becameKing =
                    orig.isKing ||
                    (orig.color === 'w' && r === 0) ||
                    (orig.color === 'b' && r === 7);
                  piece = { color: orig.color, isKing: becameKing };
                }
              }
            }

            const isCapturedGhost = capturedDuringChainKeys.has(key);

            return (
              <button
                key={key}
                type="button"
                className={[
                  'square',
                  isDark ? 'square-dark' : 'square-light',
                  isSelected ? 'square-selected' : '',
                  isTarget ? 'square-target' : '',
                  isLastMoveSquare ? 'square-last-move' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                onClick={() => handleSquareClick(r, c)}
                aria-label={`${colLabels[c]}${8 - r}`}
              >
                {c === colIndices[0] && (
                  <span className="coord-rank">{8 - r}</span>
                )}
                {r === rowIndices[rowIndices.length - 1] && (
                  <span className="coord-file">{colLabels[c]}</span>
                )}

                {isTarget && !piece && <span className="target-dot" />}

                {piece && (
                  <span
                    className={[
                      'piece',
                      piece.color === 'w' ? 'piece-white' : 'piece-black',
                      piece.isKing ? 'piece-king' : '',
                      isSelectable ? 'piece-selectable' : '',
                      isSelectable && hasMandatoryCapture ? 'piece-must-capture' : '',
                      isCapturedGhost ? 'piece-captured-ghost' : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                  >
                    {piece.isKing && (
                      <span className="king-crown" aria-hidden="true">
                        ♛
                      </span>
                    )}
                  </span>
                )}
              </button>
            );
          })
        )}
      </div>
    </div>
  );
};
