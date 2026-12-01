import { useRef } from 'react';

export default function EditableGrid({ colours, sizes, value, onChange }) {
  const refs = useRef([]);
  const setCell = (colour, size, nextValue) => {
    onChange({
      ...value,
      [colour]: { ...value[colour], [size]: nextValue },
    });
  };

  const moveFocus = (event, rowIndex, columnIndex) => {
    if (!['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Enter'].includes(event.key)) return;
    event.preventDefault();
    let nextRow = rowIndex;
    let nextColumn = columnIndex;
    if (event.key === 'ArrowDown' || event.key === 'Enter') nextRow += 1;
    if (event.key === 'ArrowUp') nextRow -= 1;
    if (event.key === 'ArrowRight') nextColumn += 1;
    if (event.key === 'ArrowLeft') nextColumn -= 1;
    if (nextRow >= 0 && nextRow < colours.length && nextColumn >= 0 && nextColumn < sizes.length) {
      refs.current[nextRow * sizes.length + nextColumn]?.focus();
    }
  };

  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <table className="w-full min-w-[560px] text-sm">
        <thead>
          <tr className="border-b border-border text-left text-text-secondary">
            <th className="p-3">Colour / size</th>
            {sizes.map((size) => <th key={size} className="p-3">{size}</th>)}
          </tr>
        </thead>
        <tbody>
          {colours.map((colour, rowIndex) => (
            <tr key={colour} className="border-b border-border/60">
              <th className="p-3 text-left font-medium text-text-primary">{colour}</th>
              {sizes.map((size, columnIndex) => {
                const cellIndex = rowIndex * sizes.length + columnIndex;
                return (
                  <td key={size} className="p-2">
                    <input
                      ref={(node) => { refs.current[cellIndex] = node; }}
                      className="input-field min-h-11 w-24"
                      type="number"
                      min="0"
                      step="1"
                      aria-label={`${colour} ${size} quantity`}
                      value={value[colour]?.[size] ?? 0}
                      onChange={(event) => setCell(colour, size, event.target.value === '' ? '' : Number(event.target.value))}
                      onKeyDown={(event) => moveFocus(event, rowIndex, columnIndex)}
                      onPaste={(event) => {
                        const text = event.clipboardData.getData('text');
                        if (!text.includes('\t') && !text.includes('\n')) return;
                        event.preventDefault();
                        const grid = text.trimEnd().split(/\r?\n/).map((line) => line.split('\t'));
                        const next = { ...value };
                        grid.forEach((values, rowOffset) => {
                          const targetColour = colours[rowIndex + rowOffset];
                          if (!targetColour) return;
                          next[targetColour] = { ...next[targetColour] };
                          values.forEach((cell, columnOffset) => {
                            const targetSize = sizes[columnIndex + columnOffset];
                            const quantity = Number(cell.trim());
                            if (targetSize && Number.isSafeInteger(quantity) && quantity >= 0) {
                              next[targetColour][targetSize] = quantity;
                            }
                          });
                        });
                        onChange(next);
                      }}
                    />
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
