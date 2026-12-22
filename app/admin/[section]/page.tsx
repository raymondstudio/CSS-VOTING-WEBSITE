const titles: Record<string, { title: string; description: string }> = {
  candidates: {
    title: "Candidate management",
    description: "Add, assign, edit, disqualify, reinstate, and preserve candidate records.",
  },
  students: {
    title: "Authorized students",
    description: "Search records, manage voting eligibility, and review turnout.",
  },
  announcements: {
    title: "Announcements",
    description: "Publish election updates, emergency notices, and configured voting status messages.",
  },
};

export function generateStaticParams() {
  return [{ section: "candidates" }, { section: "students" }, { section: "announcements" }];
}

export default async function AdminSectionPage({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  const content = titles[section] ?? {
    title: "Section not found",
    description: "The requested administration section does not exist.",
  };

  return (
    <main className="px-5 py-8 sm:px-8 lg:px-10">
      <p className="text-xs font-bold uppercase tracking-[0.16em] text-cobalt">Administration</p>
      <h1 className="mt-2 text-3xl font-semibold text-navy">{content.title}</h1>
      <section className="mt-8 max-w-5xl border border-navy/10 bg-white p-6">
        <p className="text-sm leading-6 text-navy/55">{content.description}</p>
        <button type="button" className="mt-6 h-11 border border-navy/15 px-4 text-sm font-bold text-navy" disabled>
          Database action unavailable
        </button>
      </section>
    </main>
  );
}
