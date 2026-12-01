import { useEffect, useRef, useState } from 'react';

export default function ScanInput({ label = 'Scan bundle barcode', onScan }) {
  const inputRef = useRef(null);
  const [flash, setFlash] = useState('');

  useEffect(() => { inputRef.current?.focus(); }, []);

  const submit = async (event) => {
    event.preventDefault();
    const value = inputRef.current?.value.trim();
    if (!value) return;
    const accepted = await onScan(value);
    inputRef.current.value = '';
    inputRef.current.focus();
    setFlash(accepted ? 'scan-success' : 'scan-error');
    window.setTimeout(() => setFlash(''), 350);
    if (!accepted) return;
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    const audio = new AudioContextClass();
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.frequency.value = 880;
    gain.gain.value = 0.04;
    oscillator.connect(gain);
    gain.connect(audio.destination);
    oscillator.start();
    oscillator.stop(audio.currentTime + 0.08);
    oscillator.onended = () => audio.close();
  };

  return (
    <form className={`card transition-colors ${flash === 'scan-success' ? 'ring-2 ring-success bg-success/10' : ''} ${flash === 'scan-error' ? 'ring-2 ring-error bg-error/10' : ''}`} onSubmit={submit}>
      <label className="block">
        <span className="label">{label}</span>
        <input ref={inputRef} className="input-field min-h-11" autoComplete="off" />
      </label>
      <button className="btn-primary min-h-11 mt-2" type="submit">Scan</button>
    </form>
  );
}
