/** How many titles an automation's run would act on now, from the row's check. */
export default function WouldActOn({ count }: { count: number }) {
  return (
    <p className="mt-3 text-sm text-text-primary">
      Would act on {count} {count === 1 ? 'title' : 'titles'}
    </p>
  );
}
