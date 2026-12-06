import Image from 'next/image'
import type { SVGProps } from 'react'

/** Logo HUB (líneas blancas sobre fondo transparente). */
export function Logo({ tamano = 40, className }: { tamano?: number; className?: string }) {
  return (
    <Image
      src="/logo-hub.png"
      alt="HUB"
      width={tamano}
      height={Math.round((tamano * 104) / 90)}
      className={className}
      priority
    />
  )
}

/** Logo + nombre de la plataforma. */
export function Marca({ subtitulo }: { subtitulo?: string }) {
  return (
    <div className="flex items-center gap-3">
      <Logo tamano={30} />
      <div className="leading-tight">
        <p className="texto-plata text-base font-semibold tracking-tight">Stock de Bebidas</p>
        {subtitulo && <p className="text-xs text-suave">{subtitulo}</p>}
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ Íconos de línea

type Icono = SVGProps<SVGSVGElement>

function Base({ children, ...p }: Icono) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={20}
      height={20}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...p}
    >
      {children}
    </svg>
  )
}

export const IconoInicio = (p: Icono) => (
  <Base {...p}>
    <path d="M3 10.5 12 3l9 7.5" />
    <path d="M5 9.5V21h14V9.5" />
    <path d="M10 21v-6h4v6" />
  </Base>
)

export const IconoDeposito = (p: Icono) => (
  <Base {...p}>
    <path d="M21 8 12 3 3 8v8l9 5 9-5V8Z" />
    <path d="M3 8l9 5 9-5" />
    <path d="M12 13v8" />
  </Base>
)

export const IconoMovimientos = (p: Icono) => (
  <Base {...p}>
    <path d="M7 4v16" />
    <path d="m3 8 4-4 4 4" />
    <path d="M17 20V4" />
    <path d="m21 16-4 4-4-4" />
  </Base>
)

export const IconoEventos = (p: Icono) => (
  <Base {...p}>
    <path d="M8 3h8l-1 7a3 3 0 0 1-6 0L8 3Z" />
    <path d="M12 13v7" />
    <path d="M8.5 21h7" />
  </Base>
)

export const IconoIngreso = (p: Icono) => (
  <Base {...p}>
    <path d="M12 3v12" />
    <path d="m7 10 5 5 5-5" />
    <path d="M4 17v3h16v-3" />
  </Base>
)

export const IconoCarrito = (p: Icono) => (
  <Base {...p}>
    <path d="M3 4h2l2.4 11h11L21 7H6.2" />
    <circle cx="9" cy="19.5" r="1.3" />
    <circle cx="17" cy="19.5" r="1.3" />
  </Base>
)

export const IconoBuscar = (p: Icono) => (
  <Base {...p}>
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.5-3.5" />
  </Base>
)

export const IconoUsuarios = (p: Icono) => (
  <Base {...p}>
    <circle cx="9" cy="8" r="3.5" />
    <path d="M2.5 20a6.5 6.5 0 0 1 13 0" />
    <path d="M16 4.5a3.5 3.5 0 0 1 0 7" />
    <path d="M18 14.5a6.5 6.5 0 0 1 3.5 5.5" />
  </Base>
)

export const IconoHistorial = (p: Icono) => (
  <Base {...p}>
    <path d="M3 12a9 9 0 1 0 3-6.7" />
    <path d="M3 4v4.5h4.5" />
    <path d="M12 7.5V12l3 2" />
  </Base>
)

export const IconoMas = (p: Icono) => (
  <Base {...p}>
    <circle cx="5" cy="12" r="1.4" />
    <circle cx="12" cy="12" r="1.4" />
    <circle cx="19" cy="12" r="1.4" />
  </Base>
)

export const IconoInfo = (p: Icono) => (
  <Base {...p}>
    <path d="M6 3h9l4 4v14H6z" />
    <path d="M14 3v5h5" />
    <path d="M9 12h7M9 16h5" />
  </Base>
)

export const IconoPapelera = (p: Icono) => (
  <Base {...p}>
    <path d="M4 7h16" />
    <path d="M9 7V4h6v3" />
    <path d="M6 7l1 13h10l1-13" />
    <path d="M10 11v6M14 11v6" />
  </Base>
)

export const IconoTareas = (p: Icono) => (
  <Base {...p}>
    <rect x="5" y="4" width="14" height="17" rx="2" />
    <path d="M9 4V3h6v1" />
    <path d="M8.5 10l1.5 1.5 3-3M8.5 16h7M15 10.5h.5" />
  </Base>
)

export const IconoPresupuestos = (p: Icono) => (
  <Base {...p}>
    <path d="M7 3h7l4 4v14H7z" />
    <path d="M14 3v4h4M10 12h5M10 16h5" />
  </Base>
)

export const IconoCaja = (p: Icono) => (
  <Base {...p}>
    <rect x="3" y="6" width="18" height="12" rx="2" />
    <circle cx="12" cy="12" r="2.5" />
    <path d="M6.5 9.5v5M17.5 9.5v5" />
  </Base>
)

export const IconoCajaFuerte = (p: Icono) => (
  <Base {...p}>
    <rect x="3" y="4" width="18" height="15" rx="2" />
    <circle cx="12" cy="11.5" r="3.2" />
    <path d="M12 8.3v1M12 13.7v1M8.8 11.5h1M14.2 11.5h1" />
    <path d="M6 19v2M18 19v2" />
  </Base>
)
