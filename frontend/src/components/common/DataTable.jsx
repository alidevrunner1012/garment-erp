import Spinner from './Spinner';

export default function DataTable({ columns, data, loading, emptyMsg = 'No records found', onRowClick }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-border">
      <table className="table-base">
        <thead>
          <tr>
            {columns.map((col, i) => (
              <th key={i} style={{ width: col.width }} className={col.className}>
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {loading ? (
            <tr>
              <td colSpan={columns.length} className="py-16 text-center">
                <div className="flex justify-center"><Spinner /></div>
              </td>
            </tr>
          ) : data.length === 0 ? (
            <tr>
              <td colSpan={columns.length} className="py-16 text-center text-text-muted text-sm">
                {emptyMsg}
              </td>
            </tr>
          ) : (
            data.map((row, ri) => (
              <tr
                key={row._id || ri}
                onClick={() => onRowClick?.(row)}
                className={onRowClick ? 'cursor-pointer' : ''}
              >
                {columns.map((col, ci) => (
                  <td key={ci} className={col.cellClassName}>
                    {col.render ? col.render(row[col.key], row) : row[col.key]}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
