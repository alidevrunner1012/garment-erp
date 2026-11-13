import { format, formatDistanceToNow } from 'date-fns';

export const fmt = {
  date: (d) => d ? format(new Date(d), 'dd MMM yyyy') : '-',
  dateTime: (d) => d ? format(new Date(d), 'dd MMM yyyy, HH:mm') : '-',
  timeAgo: (d) => d ? formatDistanceToNow(new Date(d), { addSuffix: true }) : '-',
  currency: (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`,
  number: (n) => Number(n || 0).toLocaleString('en-IN'),
};

export const STATUS_COLORS = {
  pending:   { bg: 'bg-warning/10',  text: 'text-warning',  border: 'border-warning/20'  },
  picking:   { bg: 'bg-info/10',     text: 'text-info',     border: 'border-info/20'     },
  partial:   { bg: 'bg-accent/10',   text: 'text-accent',   border: 'border-accent/20'   },
  completed: { bg: 'bg-success/10',  text: 'text-success',  border: 'border-success/20'  },
  verification: { bg: 'bg-warning/10', text: 'text-warning', border: 'border-warning/20' },
  verified: { bg: 'bg-success/10', text: 'text-success', border: 'border-success/20' },
  cancelled: { bg: 'bg-error/10',    text: 'text-error',    border: 'border-error/20'    },
  short:     { bg: 'bg-error/10',    text: 'text-error',    border: 'border-error/20'    },
  picked:    { bg: 'bg-success/10',  text: 'text-success',  border: 'border-success/20'  },
};

export const ROLE_COLORS = {
  admin:    'bg-purple-500/10 text-purple-400 border-purple-500/20',
  manager:  'bg-info/10 text-info border-info/20',
  salesman: 'bg-accent/10 text-accent border-accent/20',
  picker:   'bg-success/10 text-success border-success/20',
};

export const statusLabel = (s) => (s || '').replace('_', ' ').replace(/\b\w/g, c => c.toUpperCase());

export const debounce = (fn, delay) => {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), delay);
  };
};

export const cls = (...args) => args.filter(Boolean).join(' ');

export const availableStock = (v) => Math.max(0, (v?.stock || 0) - (v?.reserved_stock || 0));
