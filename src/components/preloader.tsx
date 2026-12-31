import s from "./preloader.module.css";

export function Preloader({ label = "Loading Dearly" }: { label?: string }) {
  return (
    <div role="status" className={s.loader}>
      <div className={s.emblem} data-motion="post" aria-hidden>
        <svg viewBox="0 0 220 184" fill="none">
          <ellipse
            className={s.shadow}
            cx="110"
            cy="168"
            rx="55"
            ry="5"
            fill="#62421d"
            opacity=".13"
          />
          <g className={s.mail}>
            <path
              d="M42 76 105 27Q110 23 115 27L178 76V151H42Z"
              fill="#b88b4e"
            />
            <path d="M45 78 110 29 175 78V148H45Z" fill="#ce9f5a" />
            <g className={s.note}>
              <rect
                x="55"
                y="41"
                width="110"
                height="104"
                rx="6"
                fill="#fffdf6"
                stroke="#caa873"
              />
              <rect
                x="60"
                y="46"
                width="100"
                height="94"
                rx="3"
                stroke="#efe1c7"
              />
              <path
                d="M110 75C87 60 106 51 110 61C114 51 133 60 110 75Z"
                fill="#a64a3b"
              />
              <path
                d="M78 85H142M90 92H130"
                stroke="#c1a675"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </g>
            <path
              d="M42 76 110 117 178 76V147Q178 153 172 153H48Q42 153 42 147Z"
              fill="#24634e"
            />
            <path d="M42 76 110 117 45 152Q42 151 42 147Z" fill="#205542" />
            <path
              d="M43 150 105 107Q110 103 115 107L177 150Q176 154 171 154H49Q44 154 43 150Z"
              fill="#10392e"
            />
            <path
              d="M48 148 110 106 172 148"
              stroke="#d5b97c"
              strokeWidth=".8"
            />
            <circle cx="110" cy="111" r="14" fill="#d9b470" stroke="#f1d9a1" />
            <circle cx="110" cy="111" r="10.5" stroke="#956c38" />
            <path
              d="M110 116C98 108 108 104 110 109C112 104 122 108 110 116Z"
              fill="#704421"
            />
          </g>
          {[
            [27, 53, 1],
            [181, 30, 0.8],
            [195, 105, 0.55],
            [23, 128, 0.45],
          ].map(([x, y, k], i) => (
            <g key={x} transform={`translate(${x} ${y}) scale(${k})`}>
              <path
                className={s.star}
                style={{ animationDelay: -i * 0.72 + "s" }}
                d="M0 -12Q1 -1 9 0Q1 1 0 12Q-1 1 -9 0Q-1 -1 0 -12"
                fill="#b28a48"
              />
            </g>
          ))}
        </svg>
      </div>
      <span className={s.label}>{label}</span>
      <div className={s.dots} aria-hidden>
        <i />
        <i />
        <i />
      </div>
    </div>
  );
}
