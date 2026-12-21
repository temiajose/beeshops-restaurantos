import logo from '../assets/brand-logo.png'

interface Props {
  /** Rendered square size in px. */
  size?: number
  className?: string
  alt?: string
}

/** Beeshops Place circular logo. Used on login, shell chrome and modals. */
export default function BrandLogo({ size = 96, className = '', alt = "Beeshop's Place" }: Props) {
  return (
    <img
      src={logo}
      alt={alt}
      width={size}
      height={size}
      draggable={false}
      className={`object-contain select-none ${className}`}
    />
  )
}
