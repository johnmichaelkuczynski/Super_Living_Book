import { Link } from 'wouter';

export default function NotFound() {
  return (
    <main className="flex min-h-[100dvh] flex-col items-start justify-center gap-5 px-6 md:px-[12vw]">
      <h1 className="font-serif text-4xl font-light md:text-6xl">This page is not in the book.</h1>
      <p className="text-muted-foreground">Your text is still where you left it.</p>
      <Link href="/" className="btn btn-primary" data-testid="link-home">
        Back to the text
      </Link>
    </main>
  );
}
