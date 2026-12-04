/** A marca do BotaFut: o mascote e o nome, a mesma logo do topo da homepage. */
export function Wordmark({ href, label }: { href: string; label: string }) {
  return (
    <a className="wordmark" href={href} aria-label={label}>
      <img src="./marca.svg" alt="" width="128" height="36" />
    </a>
  );
}
