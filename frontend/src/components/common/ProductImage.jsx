import { Image as ImageIcon } from 'lucide-react';
import { useImageLightbox } from '../../context/ImageLightboxContext';

export default function ProductImage({
  product,
  images,
  src,
  alt,
  className = 'w-10 h-10',
  placeholderClassName,
}) {
  const lightbox = useImageLightbox();
  const imageList = images || product?.images || [];
  const primary = imageList.find((image) => image.is_primary) || imageList[0];
  const imageSrc = src || primary?.image_url || product?.image || '';
  const imageAlt = alt || product?.style_name || product?.style_code || 'Product image';

  if (!imageSrc) {
    return (
      <div className={`${className} ${placeholderClassName || ''} rounded-lg bg-elevated border border-border flex items-center justify-center text-text-muted`} aria-label="No product photo">
        <ImageIcon size={14} />
      </div>
    );
  }

  return (
    <button
      type="button"
      className={`block ${className} rounded-lg overflow-hidden border border-border`}
      onClick={() => lightbox?.openImage({ src: imageSrc, alt: imageAlt })}
      aria-label={`View ${imageAlt}`}
    >
      <img src={imageSrc} alt={imageAlt} className="w-full h-full object-cover hover:scale-105 transition-transform" loading="lazy" />
    </button>
  );
}
