import { NextRequest, NextResponse } from 'next/server';

export function middleware(request: NextRequest) {
  if (request.nextUrl.pathname.startsWith('/proposal-sources/') || request.nextUrl.pathname.startsWith('/default-attachments/')) {
    const destination = new URL('/api/protected-source', request.url);
    destination.searchParams.set('file', decodeURIComponent(request.nextUrl.pathname));
    return NextResponse.redirect(destination);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ['/proposal-sources/:path*', '/default-attachments/:path*']
};
