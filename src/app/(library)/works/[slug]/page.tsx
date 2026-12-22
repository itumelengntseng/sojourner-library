import Link from "next/link";
import { notFound } from "next/navigation";
import { requireMember } from "@/lib/auth/member";
import { getWork } from "@/lib/manuscripts/source";
import { HALLS } from "@/lib/manuscripts/catalog";
import { Cover } from "@/components/covers/Cover";
import { Byline, LitemaBand } from "@/components/motifs";
import { WorkDesk } from "@/components/work/WorkDesk";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const member = await requireMember();
  const w = await getWork(member, (await params).slug);
  return { title: w?.title ?? "Book" };
}

export default async function WorkPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ canon?: string }> }) {
  const [{ slug }, { canon }] = await Promise.all([params, searchParams]);
  const member = await requireMember();
  const work = await getWork(member, slug);
  if (!work) notFound();
  const hall = HALLS.find((h) => h.category === work.category);
  const synopsis = work.versions.find((v) => v.meta.synopsis)?.meta.synopsis;
  const placeholder = work.versions.every((v) => v.meta.status === "placeholder");
  return (
    <article className="mx-auto grid max-w-6xl gap-10 px-4 py-10 md:grid-cols-[minmax(0,20rem)_1fr]">
      <div className="mx-auto w-full max-w-[13rem] sm:max-w-[20rem]">
        <Cover slug={work.slug} title={work.title} series={work.series} size="lg" />
        <div className="timber mt-0 h-3 rounded-sm" aria-hidden="true" />
      </div>
      <div className="min-w-0">
        <nav aria-label="Breadcrumb" className="font-mono text-xs uppercase tracking-widest text-muted">
          <Link href="/halls" className="hover:text-lamp-soft">The Halls</Link> / <Link href={`/halls/${work.category}`} className="hover:text-lamp-soft">{hall?.name}</Link>
        </nav>
        {work.series && <p className="mt-2 font-mono text-xs uppercase tracking-[0.2em] text-parchment-dim">{work.series}</p>}
        <h1 className="font-display text-4xl font-semibold leading-tight text-lamp-soft sm:text-5xl">{work.title}</h1>
        <Byline className="text-xl text-parchment" />
        <LitemaBand className="my-4 opacity-70" height={12} />
        <section aria-label="Synopsis" className="mb-6 max-w-prose font-serif text-lg leading-relaxed text-parchment-dim">
          {synopsis ? <p>{synopsis}</p> : <p className="italic">Synopsis forthcoming — the author&apos;s own words will hang here.</p>}
          {placeholder && <p className="mt-2 font-mono text-xs not-italic text-muted">This volume currently holds placeholder text until the manuscript is shelved.</p>}
        </section>
        <WorkDesk workSlug={work.slug} title={work.title} versions={work.versions} initialCanon={canon} />
      </div>
    </article>
  );
}
