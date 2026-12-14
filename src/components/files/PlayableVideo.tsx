"use client";

import { Download } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";

// A video the browser cannot read (a master in ProRes, HEVC or 4:4:4, SACRI 11/12 : « on n'arrive jamais à jouer la
// vidéo ») showed a black box and a crossed-out play sign. It says so in a sentence, with the download beside it.
const WHY: Record<number, string> = {
  2: "La vidéo n’a pas pu être chargée. Réessayez, ou téléchargez-la.",
  3: "La vidéo est abîmée ou incomplète : téléchargez-la pour vérifier.",
  4: "Ce format de vidéo ne se lit pas dans un navigateur. Téléchargez-la, ou demandez une version MP4 à l’Expert.",
};

export function PlayableVideo({
  src,
  download,
  name,
  full = true,
  className,
}: {
  src: string;
  /** The file's attachment address: the fallback offers it. */
  download?: string;
  name: string;
  /** Controls and the sentence in full; a card stays a quiet tile. */
  full?: boolean;
  className?: string;
}) {
  const [failed, setFailed] = useState<number | null>(null);
  if (failed !== null) {
    if (!full) return <span className="px-3 text-center text-xs text-white/80">Vidéo illisible ici</span>;
    return (
      <div className="flex max-w-md flex-col items-center gap-4 p-6 text-center text-white">
        <p className="text-sm leading-relaxed">{WHY[failed] ?? WHY[4]}</p>
        {download && (
          <a href={download} download={name} className="inline-flex h-10 items-center gap-2 rounded-full bg-white px-4 text-sm font-semibold text-ink">
            <Download className="size-4" aria-hidden /> Télécharger
          </a>
        )}
      </div>
    );
  }
  return (
    <video
      src={src}
      controls={full}
      muted={!full}
      playsInline
      preload="metadata"
      className={cn(className)}
      onError={(e) => setFailed(e.currentTarget.error?.code ?? 4)}
    >
      Votre navigateur ne prend pas en charge la lecture directe de vidéos.
    </video>
  );
}
