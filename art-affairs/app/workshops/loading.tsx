export default function WorkshopsLoading() {
  return (
    <main className="min-h-screen bg-[#e8e8e2] px-5 pt-32 md:px-10 lg:px-16">
      <div className="h-5 w-36 animate-pulse rounded-full bg-black/10" />
      <div className="mt-5 h-16 max-w-2xl animate-pulse rounded-2xl bg-black/10" />
      <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 8 }, (_, index) => (
          <div key={index} className="aspect-[4/5] animate-pulse rounded-[22px] bg-black/10" />
        ))}
      </div>
    </main>
  );
}
