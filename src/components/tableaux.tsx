import s from "./tableaux.module.css";
type Scene = [string, string, string, string, string, string];
// Ink, illuminated wash, fixed silhouette, animated silhouette, engraved details, motion.
const scenes: Record<string, Scene> = {
  "royal-dispatch": [
    "#42142c",
    "#a33742",
    "M168 65h144v156H168z M183 103h114m-114 14h95m-95 14h109m-109 14h72",
    "M151 50H329v21H151z M151 214h178v21H151z",
    "M221 181a19 19 0 1 0 38 0a19 19 0 1 0-38 0M228 178l12 11 13-16",
    "unroll",
  ],
  "crown-ceremony": [
    "#151339",
    "#674690",
    "M144 202Q240 154 336 202L323 225H157Z M179 226H301L327 239H153Z",
    "M150 80L195 117L240 50L285 117L330 80L306 163H174Z M174 173H306",
    "M240 95l12 22-12 18-12-18zM182 147h116",
    "lift",
  ],
  "palace-gates": [
    "#102d39",
    "#23756a",
    "M113 244V128A127 106 0 0 1 367 128V244H344V128A104 83 0 0 0 136 128V244Z",
    "M140 241V128Q146 62 237 54V241Z M159 110V237M183 80V237M209 66V237M141 159H237",
    "M146 182Q199 122 225 185Q202 223 171 181",
    "part",
  ],
  "royal-invitation": [
    "#421729",
    "#aa5966",
    "M118 90H362V226H118Z M118 226L240 131L362 226 M118 91L240 182L362 91",
    "M207 152a33 33 0 1 0 66 0a33 33 0 1 0-66 0M226 181l-9 38 24-17 22 17-10-38",
    "M221 143l10 10 9-16 10 16 9-10-5 21h-28z",
    "break",
  ],
  "empty-throne": [
    "#221430",
    "#92274f",
    "M175 205V84Q240 6 305 84V205ZM153 147H180V234H153ZM300 147H327V234H300ZM180 174H300V207H180Z",
    "M187 101Q240 58 293 101V165H187Z",
    "M190 107L248 165M223 90L291 158M291 107L233 165M257 90L189 158",
    "glow",
  ],
  "kings-scribe": [
    "#142638",
    "#266588",
    "M135 182H279L318 222H102Z M301 174H348L362 219H286Z",
    "M190 195Q254 9 350 47Q332 110 287 114L307 118Q274 156 213 163Z",
    "M185 202L323 66M218 154L227 122M253 123L286 113",
    "write",
  ],
  "golden-decree": [
    "#40200e",
    "#945c1e",
    "M166 39H314V215L277 204L240 228L202 204L166 215Z M184 63H296M184 82H296M184 100H272",
    "M240 109L250 123L269 120L273 140L288 150L274 165L271 184L251 182L240 198L226 182L207 184L205 164L190 150L206 139L210 120L229 123Z",
    "M217 150a23 23 0 1 0 46 0a23 23 0 1 0-46 0",
    "spin",
  ],
  "red-carpet": [
    "#390d1a",
    "#b13434",
    "M177 123V79A63 47 0 0 1 303 79V123Z M133 141V231M347 141V231M171 108V155M309 108V155",
    "M213 116H267L341 259H139Z",
    "M133 141Q175 212 171 108M347 141Q305 212 309 108M222 120L163 250M258 120L317 250",
    "roll",
  ],
  "rose-petal-reveal": [
    "#47112b",
    "#c64562",
    "M241 217Q246 182 237 140Q182 116 139 168Q166 229 241 217M241 217Q304 228 337 161Q268 158 241 217",
    "M238 175Q103 126 185 66Q227 22 272 55Q374 96 238 175Z",
    "M238 175Q211 90 289 76Q219 47 195 106Q270 154 274 100Q247 83 231 121",
    "bloom",
  ],
  "music-box": [
    "#272041",
    "#a15686",
    "M144 155H336L319 223H161Z M136 155L155 80H325L344 155Z M222 180H258V194H222Z",
    "M224 138V66L288 47V112Q259 139 254 116Q255 97 279 102V67L234 81V135Q197 162 198 138Q198 124 224 138Z",
    "M161 167H319M171 209H309",
    "lift",
  ],
  "handwritten-confession": [
    "#381938",
    "#9f637a",
    "M155 73L310 39L345 213L190 247Z M184 101L288 79M189 122L298 98M192 143L289 123",
    "M194 201Q227 120 235 166T267 167T304 166",
    "M261 196Q243 174 261 181Q283 163 261 196Z",
    "write",
  ],
  "across-the-distance": [
    "#0d3547",
    "#28859b",
    "M141 145a99 91 0 1 0 198 0a99 91 0 1 0-198 0 M240 54Q138 145 240 236Q342 145 240 54M141 145H339M162 94H318M162 196H318",
    "M201 111L290 66L254 142L235 114L213 131L220 109Z",
    "M105 204Q115 76 365 95",
    "fly",
  ],
  "written-in-the-stars": [
    "#131239",
    "#35358a",
    "M137 109L200 62L239 109L293 75L338 142L242 223L137 109Z",
    "M240 73L251 121L298 133L251 144L240 193L229 144L182 133L229 121Z",
    "M138 109l62-47 39 47 54-34 45 67-96 81z",
    "glow",
  ],
  "precious-gift": [
    "#381340",
    "#ac4975",
    "M161 137H319V222H161ZM231 137H249V222H231Z",
    "M147 105H333V138H147Z M240 105C117 90 203 1 240 105C280 5 358 92 240 105Z",
    "M230 106V136M250 106V136",
    "lift",
  ],
  "window-message": [
    "#0e3546",
    "#51899b",
    "M151 234V112A89 74 0 0 1 329 112V234ZM240 40V234M151 141H329M138 234H342",
    "M240 200C125 122 202 64 240 115C284 62 354 132 240 200Z",
    "M171 98L192 71M282 206L312 165",
    "bloom",
  ],
  "hidden-treasure": [
    "#301a12",
    "#94612a",
    "M138 133H342V221H138ZM163 133V221M317 133V221M219 134H261V179H219Z",
    "M138 132V105Q138 66 184 66H296Q342 66 342 105V132Z",
    "M240 150v17M163 81v49M317 81v49",
    "lift",
  ],
  "butterfly-transformation": [
    "#122943",
    "#366c84",
    "M240 189Q224 105 209 93M240 189Q256 105 271 93",
    "M239 153C79 -45 92 165 168 151C108 236 231 252 239 153Z",
    "M230 148Q95 41 183 141L218 152L177 198Q201 207 230 148Z",
    "wing",
  ],
  "snow-globe": [
    "#122f51",
    "#517cbd",
    "M150 219H330L316 243H164ZM147 129a93 93 0 1 0 186 0a93 93 0 1 0-186 0",
    "M240 67L205 119H223L188 161H212L177 192H303L268 161H292L257 119H275Z",
    "M201 99l5 5M285 92l7 7M175 149h6M301 151h6",
    "shake",
  ],
  "enchanted-mirror": [
    "#291945",
    "#855e9b",
    "M221 190H259L272 249H208Z M151 125a89 98 0 1 0 178 0a89 98 0 1 0-178 0",
    "M170 125a70 81 0 1 0 140 0a70 81 0 1 0-140 0",
    "M189 132L253 66M203 160L283 81",
    "glow",
  ],
  "firefly-messenger": [
    "#032f2f",
    "#408447",
    "M240 141Q157 48 150 122Q159 161 240 141Q315 47 331 120Q327 153 240 141M240 141Q207 75 190 81M240 141Q269 75 289 81",
    "M217 164Q242 106 263 164Q263 199 240 215Q217 199 217 164Z",
    "M221 171H259M222 184H258",
    "fly",
  ],
  "the-portal": [
    "#211644",
    "#6848bf",
    "M130 227H350L371 249H109Z M148 228V129A92 93 0 0 1 332 129V228ZM161 228V129A79 79 0 0 1 319 129V228Z",
    "M186 228V129A54 57 0 0 1 294 129V228Z",
    "M204 225L232 157H248L276 225",
    "zoom",
  ],
  "secret-map": [
    "#332115",
    "#a47743",
    "M120 72L201 45L278 72L360 45V207L278 234L201 207L120 234ZM201 45V207M278 72V234",
    "M146 186C146 87 212 174 244 114S292 97 322 90",
    "M307 74l30 31m0-31-30 31",
    "write",
  ],
  "special-delivery": [
    "#25314c",
    "#9f4845",
    "M179 133H349V223H179ZM194 147H334V209H194M240 145V210",
    "M121 117L169 57H319L350 117Z M168 57L179 117",
    "M90 157H154M106 177H161M119 197H148",
    "fly",
  ],
  "the-typewriter": [
    "#152435",
    "#44677a",
    "M146 115H334L367 212H113ZM124 214H356V232H124Z M171 134H309M164 154H316M157 174H323M189 193H291",
    "M174 113V45H306V113Z",
    "M192 64H284M192 82H262M192 100H226",
    "lift",
  ],
  "another-galaxy": [
    "#130d37",
    "#6f428f",
    "M173 143a67 67 0 1 0 134 0a67 67 0 1 0-134 0",
    "M108 202Q91 165 223 121Q375 62 372 85Q389 117 251 168Q93 230 108 202Z",
    "M175 144Q212 116 260 85M220 204Q279 181 304 145",
    "spin",
  ],
  "midnight-express": [
    "#111d39",
    "#315d7a",
    "M201 206L126 262M279 206L354 262M174 226H306M151 244H329",
    "M161 201V90Q161 41 240 41T319 90V201ZM184 92H296V145H184ZM240 92V145",
    "M189 173h18M273 173h18M208 68h64",
    "zoom",
  ],
  "sky-letter": [
    "#1d3a68",
    "#68a9cc",
    "M110 210Q71 161 140 165Q152 112 193 159Q237 159 224 210ZM260 230Q251 183 304 191Q319 137 356 186Q412 176 398 230Z",
    "M127 96L356 48L268 168L224 124L191 154L194 114Z",
    "M194 114L356 48L224 124",
    "fly",
  ],
  "the-lighthouse": [
    "#102343",
    "#2e6782",
    "M183 233L214 113H266L297 233ZM202 113V78L240 49L278 78V113ZM172 233H308 M204 154L278 171M196 185L286 202",
    "M240 96L396 42V149ZM240 96L84 42V149Z",
    "M204 78H276M225 78V112M255 78V112",
    "glow",
  ],
  "moment-in-time": [
    "#37213c",
    "#815774",
    "M146 147a94 94 0 1 0 188 0a94 94 0 1 0-188 0M212 39H268M240 39V53",
    "M240 94V147L293 174",
    "M240 62V76M240 218V232M154 147H168M311 147H325",
    "spin",
  ],
  "impossible-gift-box": [
    "#34194a",
    "#964c92",
    "M144 103L240 148L336 103V192L240 240L144 192ZM240 148V240M191 126V215M289 126V215",
    "M138 99L240 46L342 99L240 149Z",
    "M188 73L290 124M190 124L290 73",
    "lift",
  ],
  "piece-by-piece": [
    "#163642",
    "#338987",
    "M142 50H232V81C294 43 294 146 232 110V145H273C240 195 328 195 298 145H338V233H142Z",
    "M251 39H347V132H313C341 185 251 185 284 132H251V105C309 135 309 47 251 73Z",
    "M232 145V232M142 145H232",
    "join",
  ],
  "bubble-pop": [
    "#142342",
    "#327899",
    "M128 187a32 32 0 1 0 64 0a32 32 0 1 0-64 0M289 88a35 35 0 1 0 70 0a35 35 0 1 0-70 0M137 73a17 17 0 1 0 34 0a17 17 0 1 0-34 0",
    "M169 144a74 74 0 1 0 148 0a74 74 0 1 0-148 0",
    "M188 129Q198 94 233 89M304 73l13-9",
    "break",
  ],
  "guess-who": [
    "#352043",
    "#944264",
    "M112 89Q172 48 240 105Q308 48 368 89Q347 205 269 166L240 199L211 166Q133 198 112 89",
    "M146 106Q188 88 215 133Q178 149 146 106ZM334 106Q292 88 265 133Q302 149 334 106Z",
    "M239 103V168M135 91L169 79M345 91L311 79",
    "lift",
  ],
  "unexpected-call": [
    "#17333e",
    "#24856e",
    "M166 92Q240 51 314 92L332 199H148ZM136 200H344V225H136ZM210 148a30 30 0 1 0 60 0a30 30 0 1 0-60 0",
    "M120 110Q113 37 240 37T360 110L300 115L291 85Q240 66 189 85L180 115Z",
    "M228 148h24M240 136v24",
    "shake",
  ],
  "shattered-reality": [
    "#161230",
    "#5367a2",
    "M127 78L204 39L243 133ZM210 38L340 47L244 130ZM343 54L358 213L250 134ZM129 89L238 136L147 222Z",
    "M241 142L155 229L277 246ZM250 141L285 244L354 220Z",
    "M140 88L203 71L241 133L317 101",
    "break",
  ],
};
export function Tableau({
  name,
  lit,
  id,
  accent,
}: {
  name: string;
  lit: number;
  id: string;
  accent?: string;
}) {
  if (!hasTableau(name)) return null;
  const scene = scenes[name];
  const [ink, wash, base, piece, trim, motion] = scene;
  const foil = "url(#" + id + "foil)";
  const mirrored = motion === "part" || motion === "wing";
  return (
    <g
      data-art={name}
      data-motion={motion}
      data-playing={lit > 0}
      className={s.tableau}
    >
      <defs>
        <radialGradient id={id + "wash"}>
          <stop stopColor={accent || wash} />
          <stop offset="1" stopColor={ink} />
        </radialGradient>
        <linearGradient id={id + "foil"} x2=".65" y2="1">
          <stop stopColor="#fff1be" />
          <stop offset=".32" stopColor="#c28a49" />
          <stop offset=".62" stopColor="#ffdf93" />
          <stop offset="1" stopColor="#a96839" />
        </linearGradient>
      </defs>
      <rect width="480" height="288" fill={"url(#" + id + "wash)"} />
      <path
        fill={ink}
        opacity=".45"
        d="M0 288V0H185Q35 52 49 288ZM480 288V0H295Q445 52 431 288Z"
      />
      <g stroke={foil} fill="none" opacity=".55">
        <path d="M69 288V140A171 136 0 0 1 411 140V288M76 288V140A164 129 0 0 1 404 140V288" />
        <ellipse cx="240" cy="250" rx="132" ry="8" opacity=".38" />
      </g>
      {Array.from({ length: 26 }, (_, i) => (
        <path
          key={i}
          transform={
            "translate(" +
            (i % 2 ? 480 : 0) +
            " 0) scale(" +
            (i % 2 ? -1 : 1) +
            " 1) translate(" +
            (22 + ((i * 37) % 104)) +
            " " +
            (19 + ((i * 61) % 238)) +
            ") scale(" +
            ((i % 4) + 1) * 0.29 +
            ")"
          }
          fill="#ffe9ac"
          d="M0 -8L2 -2L6 0L2 2L0 8L-2 2L-6 0L-2 -2Z"
        />
      ))}
      <g
        stroke={foil}
        strokeWidth="3"
        strokeLinejoin="round"
        strokeLinecap="round"
      >
        <path d={base} fill={ink} fillOpacity=".73" fillRule="evenodd" />
        {(mirrored ? [false, true] : [false]).map((flip) => (
          <g
            key={String(flip)}
            transform={flip ? "translate(480 0) scale(-1 1)" : undefined}
          >
            <g className={s.piece}>
              <path
                d={piece}
                fill={
                  motion === "write" || name === "moment-in-time"
                    ? "none"
                    : foil
                }
                fillOpacity={mirrored || motion === "glow" ? ".45" : ".95"}
                strokeWidth="4"
                fillRule="evenodd"
              />
              <path
                d={trim}
                stroke="#fff2cd"
                strokeWidth="2.6"
                fill="none"
                style={{ filter: "drop-shadow(0 1px 1px #462218)" }}
              />
            </g>
          </g>
        ))}
      </g>
    </g>
  );
}
export function hasTableau(key: string) {
  return Object.hasOwn(scenes, key);
}
