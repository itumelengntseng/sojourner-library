import { notFound } from "next/navigation";
import { requireMember } from "@/lib/auth/member";
import { getManuscript, getWork } from "@/lib/manuscripts/source";
import { canonLabel } from "@/lib/manuscripts/catalog";
import { Reader } from "@/components/reader/Reader";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const member = await requireMember();
  const w = await getWork(member, (await params).slug);
  return { title: w ? `Reading · ${w.title}` : "Reader" };
}

export default async function ReadPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ canon?: string }> }) {
  const [{ slug }, { canon }] = await Promise.all([params, searchParams]);
  const member = await requireMember();
  const work = await getWork(member, slug);
  if (!work) notFound();
  const version = work.versions.find((v) => v.meta.canon_version === canon) ?? work.versions[0];
  const manuscript = await getManuscript(member, version.key);
  const other = work.versions.find((v) => v.key !== version.key);
  return (
    <Reader
      key={version.key}
      workSlug={work.slug}
      title={work.title}
      manuscriptKey={version.key}
      editionLabel={canonLabel(version.meta.canon_version)}
      chapters={manuscript?.chapters ?? null}
      chapterStats={version.chapters}
      otherEdition={other ? { href: `/read/${work.slug}?canon=${other.meta.canon_version}`, label: canonLabel(other.meta.canon_version) } : undefined}
    />
  );
}
