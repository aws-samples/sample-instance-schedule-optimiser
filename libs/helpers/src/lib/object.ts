export type RequiredProperty<T extends object> = {
  [P in keyof T]-?: Required<NonNullable<T[P]>>;
};

export function findMissingProperties(obj: Record<string, unknown>) {
  const missing: string[] = [];
  Object.entries(obj).forEach(([key, value]) => {
    if (value === undefined || value == null) {
      missing.push(key);
    }
  });
  return missing;
}
