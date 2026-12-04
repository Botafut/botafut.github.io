/** A marca do BotaFut: o círculo do meio-campo dividido, como na homepage. */
export function Wordmark({ href, label }: { href: string; label: string }) {
  return (
    <a className="wordmark" href={href} aria-label={label}>
      <svg viewBox="0 0 32 32" aria-hidden="true" focusable="false">
        <path className="mark__a" d="M14.5 2.08A14 14 0 0 0 14.5 29.92Z" />
        <path className="mark__b" d="M17.5 2.08A14 14 0 0 1 17.5 29.92Z" />
      </svg>
      Botafut
    </a>
  );
}
