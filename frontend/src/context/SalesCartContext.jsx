import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { useAuth } from './AuthContext';

const SalesCartContext = createContext(null);

export function useSalesCart() {
  const context = useContext(SalesCartContext);
  if (!context) throw new Error('useSalesCart must be used within SalesCartProvider');
  return context;
}

export default function SalesCartProvider({ children }) {
  const { user } = useAuth();
  const cartKey = user?._id || 'anonymous';
  const [carts, setCarts] = useState({});
  const cart = carts[cartKey] || [];

  const setCart = useCallback((updater) => {
    setCarts((current) => {
      const previous = current[cartKey] || [];
      const next = typeof updater === 'function' ? updater(previous) : updater;
      return { ...current, [cartKey]: next };
    });
  }, [cartKey]);

  const addToCart = useCallback((item) => {
    setCart((current) => {
      const index = current.findIndex((entry) => entry.variant_id === item.variant_id);
      if (index < 0) return [...current, item];
      return current.map((entry, entryIndex) => entryIndex === index
        ? { ...entry, available: item.available, qty: entry.qty + item.qty }
        : entry);
    });
  }, [setCart]);

  const updateQty = useCallback((variantId, qty) => {
    setCart((current) => current.map((item) => item.variant_id === variantId ? { ...item, qty } : item));
  }, [setCart]);

  const remove = useCallback((variantId) => {
    setCart((current) => current.filter((item) => item.variant_id !== variantId));
  }, [setCart]);

  const clear = useCallback(() => setCart([]), [setCart]);
  const value = useMemo(() => ({ cart, setCart, addToCart, updateQty, remove, clear }), [cart, setCart, addToCart, updateQty, remove, clear]);

  return <SalesCartContext.Provider value={value}>{children}</SalesCartContext.Provider>;
}
