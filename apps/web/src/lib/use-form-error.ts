'use client';

import { ApiError } from '@asp/shared';
import { useState } from 'react';

/** Splits an API error into per-field messages and a general message. */
export function useFormError() {
  const [error, setError] = useState<unknown>(null);
  const fields = error instanceof ApiError ? error.fieldErrors : {};
  const fieldKeys = Object.keys(fields);
  return {
    error,
    setError,
    clear: () => setError(null),
    field: (name: string) => fields[name],
    /** Show the banner unless every issue is attached to a visible field. */
    banner: (visibleFields: string[]) =>
      error && !(fieldKeys.length > 0 && fieldKeys.every((k) => visibleFields.includes(k))) ? error : null,
  };
}
