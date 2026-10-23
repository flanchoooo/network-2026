export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <span className="brand">
      <svg viewBox="0 0 40 40" fill="none" aria-hidden="true">
        <path
          d="M20 7a13 13 0 0 0-13 13h8a5 5 0 0 1 5-5V7Zm0 26a13 13 0 0 0 13-13h-8a5 5 0 0 1-5 5v8Z"
          fill="currentColor"
        />
        <path
          d="M33 20A13 13 0 0 0 20 7v8a5 5 0 0 1 5 5h8ZM7 20a13 13 0 0 0 13 13v-8a5 5 0 0 1-5-5H7Z"
          fill="#ebc946"
        />
        <circle cx="9" cy="7" r="3" fill="currentColor" />
        <circle cx="31" cy="33" r="3" fill="#ebc946" />
      </svg>
      {!compact && (
        <span className="brand-wordmark">
          <strong>Network</strong>
          <small>CONNECTION</small>
        </span>
      )}
    </span>
  )
}
