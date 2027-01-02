/** As many chilis as a KDS ticket shows for a choice. */
export const Chilis = ({ level }: { level: number }) => (
  <span className="inline-flex items-center align-middle">
    <span className="sr-only">
      {level} {level === 1 ? "chili" : "chilis"}
    </span>
    {Array.from({ length: level }, (_, index) => (
      <svg
        // biome-ignore lint/suspicious/noArrayIndexKey: they are all alike
        key={index}
        aria-hidden="true"
        viewBox="0 0 16 24"
        className="h-[18px] w-3"
      >
        <path
          fill="#D32F2F"
          d="M5.2 6.6C4 11.5 5 18.4 12.6 22.6c.9.5 1.7-.5 1.1-1.3-2.6-3.6-2.2-8.6-2.2-13 0-3.4-5.4-5-6.3-1.7Z"
        />
        <path
          fill="none"
          stroke="#2E7D32"
          strokeWidth={2.2}
          strokeLinecap="round"
          d="M4.9 7.2c2.2-1.5 4.8-1.2 6.8.5M8.3 5.9C8.2 4 7.5 2.5 6 1.5"
        />
      </svg>
    ))}
  </span>
);
