import { useId } from 'react'

type FrameProps = {
    shape: 'round' | 'square' | 'cat-eye' | 'aviator'
    color: string
    sun: boolean
    className?: string
    progress?: number
}

// Each drawing starts at the midpoint of the bridge. The two halves share a
// continuous finish and can be recolored independently of the lenses.
const cuts = {
    square: {
        rim: 'M541 104 C503 104 475 91 428 79 C346 59 176 58 70 79 Q44 83 45 98 L48 144 C49 156 62 155 68 178 C80 229 75 320 120 354 C156 382 262 390 336 378 C424 364 449 329 472 245 L496 175 Q503 149 541 149',
        lens: 'M104 156 C103 125 120 113 152 108 C238 95 351 99 408 116 C446 127 459 147 454 190 C444 260 429 318 382 340 C330 364 210 364 160 344 C117 327 108 261 104 156Z',
        shine: 'M53 97 C54 86 117 80 171 76 C297 67 396 73 474 98',
        glint: 'M128 107 C192 94 345 88 412 113',
        hingeX: 72,
        hingeY: 121,
        floor: 399,
    },
    round: {
        rim: 'M541 130 C507 130 495 122 466 106 C420 78 377 44 283 44 C205 44 148 69 108 107 Q102 112 86 115 L60 120 Q52 122 53 131 L57 163 Q58 171 70 174 Q84 178 85 209 C88 318 164 399 282 399 C388 399 453 337 476 253 C484 222 484 206 498 196 C502 192 499 182 503 174 Q511 154 541 154',
        lens: 'M111 207 C111 128 180 71 282 71 C377 71 458 117 458 202 C458 302 384 379 283 379 C181 379 111 303 111 207Z',
        shine: 'M66 125 C99 121 108 118 130 100 C197 45 328 27 430 90',
        glint: 'M116 166 C142 88 249 45 363 78',
        hingeX: 78,
        hingeY: 144,
        floor: 415,
    },
    'cat-eye': {
        rim: 'M541 130 C505 130 481 121 437 110 C319 79 239 104 62 45 Q30 34 37 61 L51 132 C52 140 70 146 76 161 C95 210 93 274 129 322 C166 371 236 395 320 386 C405 377 452 333 476 249 L493 193 C499 172 514 164 541 164',
        lens: 'M115 159 C109 135 116 120 147 119 C235 115 357 120 419 148 C450 162 461 182 450 223 C428 307 396 348 315 358 C236 368 170 341 146 283 C131 248 120 189 115 159Z',
        shine: 'M45 63 C41 47 69 56 119 68 C227 96 302 89 405 109',
        glint: 'M111 126 C153 98 340 113 412 138',
        hingeX: 75,
        hingeY: 99,
        floor: 404,
    },
    aviator: {
        rim: 'M541 140 C515 140 500 151 485 169 C484 97 406 61 293 61 C153 61 89 92 72 155 L50 155 L50 181 L67 181 C56 253 73 331 130 374 C208 432 336 377 421 298 C457 265 482 218 485 195 Q505 153 541 153',
        lens: 'M80 193 C85 103 143 73 294 73 C401 73 472 109 472 179 C472 266 335 368 236 383 C137 398 71 323 80 193Z',
        shine: 'M77 166 C87 73 205 65 295 65 C392 65 477 95 480 171',
        glint: 'M89 160 C110 102 160 72 304 74',
        hingeX: 64,
        hingeY: 168,
        floor: 412,
    },
}

const views = ['', 'translate(1080 0) scale(-1 1)']

export function FrameArt({ shape, color, sun, className, progress = 0 }: FrameProps) {
    // With no GPU context, separate the native vector parts on the same timeline.
    const ease = (a: number, b: number) => {
        const t = Math.max(0, Math.min(1, (progress - a) / (b - a)))
        return t * t * (3 - 2 * t)
    }
    const lift = ease(0.1, 0.46) - ease(0.56, 0.84)
    const sweep = ease(0.76, 1)
    const tilt = lift * 5
    const prefix = 'frame-' + useId().replace(/[^a-zA-Z0-9_-]/g, '')
    const id = (name: string) => prefix + '-' + name
    const paint = (name: string) => 'url(#' + id(name) + ')'
    const { rim, lens, shine, glint, hingeX: x, hingeY: y, floor } = cuts[shape]
    const metal = shape === 'aviator'
    const shell = color.toLowerCase() === '#954b2a'
    const hex = color.replace(/^#/, '')
    const expanded = hex.length === 3 ? hex.replace(/./g, '$&$&') : hex
    const rgb = [0, 2, 4].map((i) => parseInt(expanded.slice(i, i + 2), 16))
    const tone = (amount: number) => {
        const shade = rgb.map((v) => Math.round(v * (1 - Math.abs(amount)) + Math.max(0, amount) * 255))
        return `rgb(${shade.join(',')})`
    }

    return (
        <svg
            className={className}
            viewBox="0 0 1080 480"
            width="100%"
            height="100%"
            fill="none"
            style={{ overflow: 'visible' }}
            aria-hidden="true"
            focusable="false"
            xmlns="http://www.w3.org/2000/svg"
        >
            <defs>
                <linearGradient id={id('acetate')} x1="0" y1="0" x2="0.12" y2="1">
                    <stop stopColor={tone(-0.48)} />
                    <stop offset=".065" stopColor={tone(0.08)} />
                    <stop offset=".125" stopColor={tone(-0.12)} />
                    <stop offset=".33" stopColor={tone(-0.5)} />
                    <stop offset=".60" stopColor={tone(-0.24)} />
                    <stop offset=".86" stopColor={tone(0.08)} />
                    <stop offset=".96" stopColor={tone(-0.06)} />
                    <stop offset="1" stopColor={tone(-0.38)} />
                </linearGradient>
                <linearGradient id={id('edge')} x1="0" y1="0" x2="1" y2=".28">
                    <stop stopColor={tone(-0.57)} />
                    <stop offset=".07" stopColor={tone(0.38)} />
                    <stop offset=".12" stopColor={tone(-0.32)} />
                    <stop offset=".23" stopColor={tone(-0.76)} />
                    <stop offset=".75" stopColor={tone(-0.48)} />
                    <stop offset=".92" stopColor={tone(0.26)} />
                    <stop offset="1" stopColor={tone(-0.59)} />
                </linearGradient>
                <linearGradient id={id('metal')} x1=".1" x2=".9" y1="0" y2="1">
                    <stop stopColor="#80552e" />
                    <stop offset=".23" stopColor="#ffebb3" />
                    <stop offset=".30" stopColor="#fffef3" />
                    <stop offset=".51" stopColor="#c89154" />
                    <stop offset=".73" stopColor="#6a4827" />
                    <stop offset=".9" stopColor="#efdcac" />
                    <stop offset="1" stopColor="#ffefcb" />
                </linearGradient>
                <linearGradient id={id('tint')} x1=".48" y1="0" x2=".52" y2="1">
                    <stop stopColor={sun ? '#0d161a' : '#6d898c'} stopOpacity={sun ? 1 : 0.24} />
                    <stop
                        offset=".46"
                        stopColor={sun ? tone(-0.52) : '#dceff2'}
                        stopOpacity={sun ? 0.97 : 0.33}
                    />
                    <stop
                        offset=".84"
                        stopColor={sun ? tone(-0.28) : '#ddedee'}
                        stopOpacity={sun ? 0.8 : 0.14}
                    />
                    <stop
                        offset="1"
                        stopColor={sun ? tone(-0.19) : '#add0d4'}
                        stopOpacity={sun ? 0.74 : 0.28}
                    />
                </linearGradient>
                <linearGradient id={id('window')} x1="0" x2=".25" y1=".13" y2=".94">
                    <stop stopColor="white" stopOpacity={sun ? 0.1 : 0.3} />
                    <stop offset=".66" stopColor="white" stopOpacity="0" />
                    <stop offset="1" stopColor="#add1df" stopOpacity=".12" />
                </linearGradient>
                <linearGradient id={id('flash')}>
                    <stop stopColor="white" stopOpacity=".04" />
                    <stop offset=".21" stopColor="white" stopOpacity=".83" />
                    <stop offset=".48" stopColor="white" stopOpacity=".19" />
                    <stop offset=".8" stopColor="white" stopOpacity=".42" />
                    <stop offset="1" stopColor="white" stopOpacity="0" />
                </linearGradient>
                <radialGradient id={id('shadow')}>
                    <stop stopColor="#14261e" stopOpacity=".55" />
                    <stop offset=".53" stopColor="#152321" stopOpacity=".18" />
                    <stop offset="1" stopColor="#15382c" stopOpacity="0" />
                </radialGradient>
                {shell && (
                    <pattern
                        id={id('shell')}
                        width="119"
                        height="87"
                        patternUnits="userSpaceOnUse"
                        patternTransform="rotate(23) scale(.79)"
                    >
                        <rect width="119" height="87" fill="#2b130d" />
                        <path
                            fill="#a5521d"
                            d="M21 4 Q68 5 55 27 C52 62 28 36 17 31 C8 27 12 20 17 15 Q10 6 21 4M70 42 C82 22 97 40 110 54 C117 69 91 80 81 74 C52 78 69 52 70 42M12 68 C28 68 37 53 41 63 C40 82 17 81 12 68M84 11 C94 6 105 9 108 24 C99 32 85 20 84 11"
                        />
                        <path
                            fill="#e99f51"
                            opacity=".69"
                            d="M19 9 Q49 11 41 21 C30 29 8 28 19 9M86 44 Q108 42 97 70 Q80 61 86 44M29 69 Q39 64 33 72 Q26 77 21 72Z M92 12 Q102 10 104 21 Q92 21 92 12"
                        />
                        <path
                            fill="#140e09"
                            opacity=".82"
                            d="M47 5 C55 17 79 15 85 30 C81 39 57 33 47 5 M36 61 Q33 42 19 49 C3 54 15 67 36 61 M107 55 Q108 68 89 65 Q89 54 107 55M63 55 Q46 48 39 43 C45 34 64 38 63 55"
                        />
                    </pattern>
                )}
                <clipPath id={id('clip')}>
                    <path d={lens} />
                </clipPath>
            </defs>

            {/* Contact shadows under the bevels and the two crossed temples. */}
            <ellipse cx="540" cy={floor + 1} rx="505" ry="42" fill={paint('shadow')} opacity=".20" />
            {views.map((transform, i) => (
                <g key={i} transform={transform}>
                    <ellipse
                        cx={metal ? 215 : 271}
                        cy={floor}
                        rx={metal ? 160 : 224}
                        ry="17"
                        fill={paint('shadow')}
                        opacity=".52"
                    />
                    <ellipse
                        cx={metal ? 205 : 260}
                        cy={floor - 6}
                        rx={shape === 'square' ? 166 : 92}
                        ry="7"
                        fill={paint('shadow')}
                        opacity=".53"
                    />
                </g>
            ))}
            <g
                transform={
                    'translate(540 235) rotate(' +
                    -tilt +
                    ') scale(' +
                    (1 - 0.24 * lift) +
                    ' ' +
                    (1 - 0.18 * lift) +
                    ') translate(-540 -235)'
                }
            >
                <g transform={'translate(' + -78 * lift + ' ' + 133 * lift + ')'}>
                    {views.map((transform, i) => {
                        if (metal) {
                            const wire = `M64 168 Q360 178 729 ${202 + i * 32} Q778 ${206 + i * 32} 809 ${243 + i * 23}`
                            const ear = `M791 ${227 + i * 23} Q809 ${237 + i * 23} 876 308`
                            return (
                                <g key={i} transform={transform} strokeLinecap="round">
                                    <path d={wire} stroke={tone(-0.6)} strokeWidth="10" />
                                    <path d={wire} stroke={paint('acetate')} strokeWidth="7" />
                                    <path
                                        d={wire}
                                        stroke={paint('flash')}
                                        strokeWidth="2.5"
                                        transform="translate(0 -2)"
                                    />
                                    <path d={ear} stroke={tone(-0.71)} strokeWidth="21" />
                                    <path d={ear} stroke={tone(-0.49)} strokeWidth="16" />
                                    <path
                                        d={ear}
                                        stroke={paint('flash')}
                                        strokeWidth="2"
                                        transform="translate(4 -4)"
                                    />
                                </g>
                            )
                        }
                        const h = 157 + i * 26
                        const arm = `M${x} ${y - 14} C230 ${h - 18} 416 ${h - 7} 707 ${h} Q788 ${h + 2} 815 ${h + 30} L891 289 C904 309 881 330 863 307 L798 ${h + 60} Q769 ${h + 27} 706 ${h + 28} C461 ${h + 28} 259 ${h + 17} ${x + 3} ${y + 15}Z`
                        return (
                            <g key={i} transform={transform}>
                                <path d={arm} fill={paint('acetate')} stroke={tone(-0.64)} strokeWidth="3" />
                                {shell && <path d={arm} fill={paint('shell')} opacity=".62" />}
                                <path
                                    d={`M${x} ${y - 11} C230 ${h - 15} 416 ${h - 4} 707 ${h + 3} Q788 ${h + 5} 815 ${h + 34} L889 293`}
                                    stroke={paint('flash')}
                                    strokeWidth="2.5"
                                    opacity=".68"
                                />
                                <path
                                    d={`M${x} ${y + 1} Q199 ${h + 6} 346 ${h + 4}`}
                                    stroke={paint('metal')}
                                    strokeWidth="2"
                                    opacity=".56"
                                />
                            </g>
                        )
                    })}
                </g>
                {metal && (
                    <>
                        <rect x="420" y="81" width="240" height="14" rx="5" fill={paint('edge')} />
                        <rect x="420" y="81" width="240" height="10" rx="3" fill={paint('acetate')} />
                        <path d="M420 83H660" stroke={paint('flash')} strokeWidth="2.5" />
                    </>
                )}

                {views.map((transform, i) => (
                    <g key={i} transform={transform} strokeLinejoin="round" strokeLinecap="round">
                        {metal && (
                            <g transform="rotate(20 478 232)">
                                <rect
                                    x="465"
                                    y="195"
                                    width="30"
                                    height="77"
                                    rx="15"
                                    fill="#d7e4df"
                                    fillOpacity=".66"
                                    stroke="#9ca9a8"
                                    strokeWidth="2"
                                />
                                <path d="M484 207 Q499 232 477 241" stroke={paint('metal')} strokeWidth="7" />
                                <circle cx="477" cy="241" r="6" fill={paint('metal')} />
                                <path d="M471 211V246" stroke="white" strokeWidth="3" opacity=".77" />
                            </g>
                        )}
                        <path
                            d={rim + 'Z ' + lens}
                            fillRule="evenodd"
                            fill={paint('edge')}
                            transform={metal ? 'translate(0 3)' : 'translate(0 6)'}
                        />
                        <path d={rim + 'Z ' + lens} fillRule="evenodd" fill={paint('acetate')} />
                        {shell && (
                            <path
                                d={rim + 'Z ' + lens}
                                fillRule="evenodd"
                                fill={paint('shell')}
                                opacity=".77"
                            />
                        )}
                        <path d={rim} stroke={paint('edge')} strokeWidth={metal ? 1.5 : 2.6} />
                        <path d={lens} stroke={paint('edge')} strokeWidth={metal ? 2 : 4} />
                        <path
                            d={lens}
                            stroke="white"
                            strokeWidth="1.7"
                            strokeOpacity=".47"
                            transform="translate(0 2)"
                        />
                        <path d={shine} stroke={paint('flash')} strokeWidth="3.5" />
                        <path d={glint} stroke={paint('flash')} strokeWidth="2" opacity=".85" />
                        <g transform={`translate(${x} ${y}) rotate(${shape === 'cat-eye' ? 25 : -4})`}>
                            {shape === 'cat-eye' ? (
                                <path
                                    d="M-18 -5 Q-3 3 19 0 Q-6 13 -18 -5"
                                    fill={paint('metal')}
                                    stroke="#342313"
                                    strokeWidth="1"
                                />
                            ) : shape === 'square' ? (
                                <path
                                    d="M-16 0 Q-6 -8 17 0 Q-6 8 -16 0"
                                    fill={paint('metal')}
                                    stroke="#281d0f"
                                />
                            ) : (
                                [-7, 7].map((dx) => (
                                    <circle key={dx} cx={dx} r="4.5" fill={paint('metal')} stroke="#4a351c" />
                                ))
                            )}
                        </g>
                    </g>
                ))}
                {views.map((transform, i) => (
                    <g key={i} transform={'translate(' + 80 * lift + ' ' + -160 * lift + ') ' + transform}>
                        {lift > 0 && (
                            <path
                                d={lens}
                                fill="#c7edea"
                                fillOpacity={0.33 * lift}
                                stroke="#537d78"
                                strokeWidth={4 * lift}
                                strokeOpacity={0.86 * lift}
                            />
                        )}
                        <path d={lens} fill={paint('tint')} />
                        <g clipPath={paint('clip')}>
                            <g transform={i === 0 ? '' : 'translate(558 0) scale(-1 1)'}>
                                <path
                                    fill={paint('window')}
                                    d="M22 15H304L64 370H0Z M322 15H352L109 370H81Z M477 15H622L376 370H265Z"
                                />
                                <path
                                    d="M56 160 Q201 61 529 165"
                                    stroke="white"
                                    opacity=".10"
                                    strokeWidth="8"
                                />
                            </g>
                            <path
                                d={lens}
                                stroke={tone(-0.54)}
                                opacity=".16"
                                strokeWidth="22"
                                transform="translate(0 4)"
                            />
                        </g>
                        {sweep > 0 && sweep < 1 && (
                            <g clipPath={paint('clip')}>
                                <path
                                    d="M-80 420 L120 20"
                                    stroke="white"
                                    strokeWidth="55"
                                    opacity=".36"
                                    transform={'translate(' + ((i ? 1 - sweep : sweep) * 1260 - 180) + ' 0)'}
                                />
                            </g>
                        )}
                    </g>
                ))}
            </g>
        </svg>
    )
}
