/** Assinatura em texto. Trocar pelo arquivo oficial do logo quando o box enviar. */
export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`titulo inline-block text-3xl leading-none ${className}`}>
      PURE
      <span className="block font-sans text-[0.29em] font-semibold not-italic">
        Training Club
      </span>
    </span>
  );
}
