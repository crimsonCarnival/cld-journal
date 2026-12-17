'use client';

import type { ComponentProps } from 'react';

import { isPlainLeftClick, navigate } from './navigate';

/** An <a> inside the signed-in app: navigates without a server round trip. */
export function AppLink({ href, onClick, ...rest }: ComponentProps<'a'> & { href: string }) {
  return (
    <a
      href={href}
      onClick={(event) => {
        onClick?.(event);
        if (!isPlainLeftClick(event)) return;
        event.preventDefault();
        navigate(href);
      }}
      {...rest}
    />
  );
}
