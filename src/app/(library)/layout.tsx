import { requireMember } from "@/lib/auth/member";
import { Header } from "@/components/shell/Header";
import { LibraryProvider } from "@/components/LibraryProvider";

export default async function LibraryLayout({ children }: { children: React.ReactNode }) {
  const member = await requireMember();
  return (
    <LibraryProvider member={{ id: member.id, name: member.name, role: member.role, mode: member.mode }}>
      <Header member={member} />
      <main id="main" className="relative">{children}</main>
    </LibraryProvider>
  );
}
