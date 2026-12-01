import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { X } from 'lucide-react';

const ImageLightboxContext = createContext(null);

export function useImageLightbox() {
  return useContext(ImageLightboxContext);
}

export default function ImageLightboxProvider({ children }) {
  const [image, setImage] = useState(null);
  const close = useCallback(() => setImage(null), []);

  useEffect(() => {
    if (!image) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') close();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [image, close]);

  return (
    <ImageLightboxContext.Provider value={{ openImage: setImage }}>
      {children}
      {image && (
        <div
          className="fixed inset-0 z-[100] bg-black/85 p-4 flex items-center justify-center"
          role="dialog"
          aria-modal="true"
          aria-label={image.alt}
          onClick={close}
        >
          <button type="button" className="absolute top-4 right-4 btn-ghost text-white" onClick={close} aria-label="Close image preview">
            <X size={24} />
          </button>
          <img
            src={image.src}
            alt={image.alt}
            className="max-w-full max-h-full object-contain rounded-lg"
            onClick={(event) => event.stopPropagation()}
          />
        </div>
      )}
    </ImageLightboxContext.Provider>
  );
}
