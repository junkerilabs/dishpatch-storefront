import { platformWordmark } from "@/lib/platform";

// The platform's logo as its owner drew it, from heyord-logo-horizontal.svg.
// It keeps its own colors, which the admin's do not follow.
const orange = "#E94E1B";

/** Where each letter stands, and its outline. */
const letters = [
  [
    0,
    "M420 866Q477 990 563.0 1046.0Q649 1102 768 1102Q940 1102 1032.0 996.0Q1124 890 1124 686V0H844V606Q844 891 651 891Q549 891 486.5 803.5Q424 716 424 579V0H143V1484H424V1079Q424 970 416 866Z",
  ],
  [
    97.58,
    "M586 -20Q342 -20 211.0 124.5Q80 269 80 546Q80 814 213.0 958.0Q346 1102 590 1102Q823 1102 946.0 947.5Q1069 793 1069 495V487H375Q375 329 433.5 248.5Q492 168 600 168Q749 168 788 297L1053 274Q938 -20 586 -20ZM586 925Q487 925 433.5 856.0Q380 787 377 663H797Q789 794 734.0 859.5Q679 925 586 925Z",
  ],
  [
    185.97,
    "M283 -425Q182 -425 106 -412V-212Q159 -220 203 -220Q263 -220 302.5 -201.0Q342 -182 373.5 -138.0Q405 -94 444 11L16 1082H313L483 575Q523 466 584 241L609 336L674 571L834 1082H1128L700 -57Q614 -265 521.5 -345.0Q429 -425 283 -425Z",
  ],
  [
    274.37,
    "M1171 542Q1171 279 1025.0 129.5Q879 -20 621 -20Q368 -20 224.0 130.0Q80 280 80 542Q80 803 224.0 952.5Q368 1102 627 1102Q892 1102 1031.5 957.5Q1171 813 1171 542ZM877 542Q877 735 814.0 822.0Q751 909 631 909Q375 909 375 542Q375 361 437.5 266.5Q500 172 618 172Q877 172 877 542Z",
  ],
  [
    371.95,
    "M143 0V828Q143 917 140.5 976.5Q138 1036 135 1082H403Q406 1064 411.0 972.5Q416 881 416 851H420Q461 965 493.0 1011.5Q525 1058 569.0 1080.5Q613 1103 679 1103Q733 1103 766 1088V853Q698 868 646 868Q541 868 482.5 783.0Q424 698 424 531V0Z",
  ],
  [
    432.29,
    "M844 0Q840 15 834.5 75.5Q829 136 829 176H825Q734 -20 479 -20Q290 -20 187.0 127.5Q84 275 84 540Q84 809 192.5 955.5Q301 1102 500 1102Q615 1102 698.5 1054.0Q782 1006 827 911H829L827 1089V1484H1108V236Q1108 136 1116 0ZM831 547Q831 722 772.5 816.5Q714 911 600 911Q487 911 432.0 819.5Q377 728 377 540Q377 172 598 172Q709 172 770.0 269.5Q831 367 831 547Z",
  ],
] as const;

/** The square with the letter, up to its edge, on its own 448 by 448. */
function Tile() {
  return (
    <>
      <rect x="32" y="32" width="448" height="448" rx="112" fill={orange} />
      <rect x="150" y="128" width="62" height="256" rx="31" fill="#FFFFFF" />
      <path
        d="M181 272Q181 196 256 196Q331 196 331 272L331 316"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="62"
        strokeLinecap="round"
      />
      <circle cx="331" cy="384" r="31" fill="#FFFFFF" />
    </>
  );
}

/** The platform's mark and name. */
export function Logo({
  height = 32,
  dark = false,
}: {
  height?: number;
  /** On a dark bar, where the name is white. */
  dark?: boolean;
}) {
  return (
    <span className="inline-flex flex-none">
      <svg
        viewBox="34 34 838 252"
        height={height}
        width={(height * 838) / 252}
        aria-hidden="true"
        className="block"
      >
        <g transform="translate(16 16) scale(0.5625)">
          <Tile />
        </g>
        <g transform="translate(348 218)" fill={dark ? "#FFFFFF" : "#1E1B33"}>
          {letters.map(([x, outline]) => (
            <path
              key={x}
              transform={`translate(${x} 0) scale(0.08203 -0.08203)`}
              d={outline}
            />
          ))}
        </g>
      </svg>
      <span className="sr-only">{platformWordmark}</span>
    </span>
  );
}
