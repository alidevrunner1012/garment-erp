import { useCallback, useRef, useState } from 'react';

const createKey = () => {
  if (!globalThis.crypto?.randomUUID) throw new Error('Secure idempotency keys are unavailable in this browser.');
  return globalThis.crypto.randomUUID();
};

export default function useIdempotentSubmit() {
  const key = useRef(null);
  const [pending, setPending] = useState(false);
  const [conflict, setConflict] = useState(false);

  const open = useCallback(() => {
    key.current = createKey();
    setConflict(false);
  }, []);

  const submit = useCallback(async (request) => {
    if (!key.current) key.current = createKey();
    setPending(true);
    setConflict(false);
    try {
      const result = await request(key.current);
      key.current = null;
      return result;
    } catch (error) {
      if ((error?.response?.data?.code || error?.code) === 'VERSION_CONFLICT') setConflict(true);
      throw error;
    } finally {
      setPending(false);
    }
  }, []);

  const reset = useCallback(() => {
    key.current = null;
    setConflict(false);
  }, []);

  return { open, submit, reset, pending, conflict };
}
