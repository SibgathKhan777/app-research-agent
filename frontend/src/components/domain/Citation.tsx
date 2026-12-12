import { ExternalLink, ShieldCheck } from "lucide-react";
import { hostOf, safeHref } from "../../lib/format";
import { cn } from "../ui";

/** An evidence quote. The serif face marks text lifted from a source, as opposed to the app's own words. */
export function Citation({ url, quote, official, className }: { url: string; quote: string; official?: boolean | null; className?: string }) {
  const href = safeHref(url);
  return (
    <figure className={cn("border-l-2 border-line-strong pl-3", className)}>
      <blockquote className="font-serif text-[15px] leading-relaxed text-ink">{quote || <span className="text-ink-3 italic">(empty quote)</span>}</blockquote>
      <figcaption className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-ink-3">
        {href ? (
          <a href={href} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1 text-ink-2 underline-offset-2 hover:underline">
            {hostOf(url)}<ExternalLink aria-hidden className="size-3" /><span className="sr-only">(opens in a new tab)</span>
          </a>
        ) : <span>{url}</span>}
        {official === true && <span className="inline-flex items-center gap-1 text-accent"><ShieldCheck aria-hidden className="size-3" />Official domain</span>}
        {official === false && <span>Third-party source</span>}
      </figcaption>
    </figure>
  );
}
