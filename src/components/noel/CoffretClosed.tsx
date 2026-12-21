import Link from "next/link";

// À la place du champ d'écriture, une fois les 10 jours d'une carte passés : l'historique et les livrables restent.
export function CoffretClosed({ expertName, filesHref }: { expertName: string; filesHref: string }) {
  return (
    <div role="status" className="mx-auto flex w-full max-w-3xl flex-col gap-3 rounded-2xl border border-line bg-soft px-4 py-3 sm:flex-row sm:items-center">
      <p className="min-w-0 flex-1 text-[14px] text-ink">
        <b className="block">Tes 10 jours avec {expertName} sont terminés.</b>
        Cette conversation est fermée : tes livrables restent à toi.
      </p>
      <Link href={filesHref} className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-xl bg-brand px-4 text-[14px] font-semibold text-on-brand hover:opacity-90">
        Voir mes livrables
      </Link>
    </div>
  );
}
