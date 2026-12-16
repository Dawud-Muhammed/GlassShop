import { forwardRef, useId, useImperativeHandle, useRef } from 'react'
import { pose, type HeroRigPose } from './heroPose'

export interface FallbackSvgHandle {
    applyPose: (p: HeroRigPose) => void
}

/**
 * Layered SVG eyewear assembly driven by the exact same pure pose(progress) function.
 * Activated only when WebGL context creation fails or loses context.
 */
export const FallbackSvgRig = forwardRef<
    FallbackSvgHandle,
    {
        className?: string
        initialProgress?: number
        frameColor?: string
        sun?: boolean
    }
>(function FallbackSvgRig({ className = '', initialProgress = 0, frameColor = '#0B1B2B', sun = false }, ref) {
    const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '')
    const shadowRef = useRef<SVGEllipseElement>(null)
    const rootRef = useRef<SVGGElement>(null)
    const templeLRef = useRef<SVGGElement>(null)
    const templeRRef = useRef<SVGGElement>(null)
    const hingeLRef = useRef<SVGGElement>(null)
    const hingeRRef = useRef<SVGGElement>(null)
    const padsRef = useRef<SVGGElement>(null)
    const lensLRef = useRef<SVGGElement>(null)
    const lensRRef = useRef<SVGGElement>(null)

    const applyPose = (rigPose: HeroRigPose) => {
        const yawRad = ((rigPose.camera.yawDeg + 30) * Math.PI) / 180
        const skew = Math.sin(yawRad) * 0.14
        const scaleX = Math.max(0.56, Math.cos(yawRad * 0.45))
        if (rootRef.current) {
            rootRef.current.setAttribute(
                'transform',
                `translate(540 245) scale(${scaleX.toFixed(3)} 1) skewY(${(skew * 14).toFixed(2)}) translate(-540 -245)`,
            )
        }
        if (shadowRef.current) {
            shadowRef.current.setAttribute('rx', String(Math.round(350 * rigPose.shadow.scaleX)))
            shadowRef.current.setAttribute('ry', String(Math.round(28 * rigPose.shadow.scaleZ)))
            shadowRef.current.setAttribute('opacity', rigPose.shadow.opacity.toFixed(2))
        }
        const txL = rigPose.parts.templeL.x * 160
        const tzL = rigPose.parts.templeL.z * 190
        templeLRef.current?.setAttribute('transform', `translate(${(txL + tzL * 0.55).toFixed(1)} ${(tzL * 0.14).toFixed(1)})`)
        const txR = rigPose.parts.templeR.x * 160
        const tzR = rigPose.parts.templeR.z * 190
        templeRRef.current?.setAttribute('transform', `translate(${(txR - tzR * 0.55).toFixed(1)} ${(tzR * 0.14).toFixed(1)})`)

        const hxL = rigPose.parts.hingeL.x * 150
        const hzL = rigPose.parts.hingeL.z * 150
        hingeLRef.current?.setAttribute('transform', `translate(${(hxL + hzL * 0.35).toFixed(1)} ${(hzL * 0.1).toFixed(1)})`)
        const hxR = rigPose.parts.hingeR.x * 150
        const hzR = rigPose.parts.hingeR.z * 150
        hingeRRef.current?.setAttribute('transform', `translate(${(hxR - hzR * 0.35).toFixed(1)} ${(hzR * 0.1).toFixed(1)})`)

        const py = -rigPose.parts.padsL.y * 160
        const pz = -rigPose.parts.padsL.z * 90
        padsRef.current?.setAttribute('transform', `translate(0 ${(py + pz * 0.15).toFixed(1)})`)

        const lxL = rigPose.parts.lensL.x * 180
        const lzL = rigPose.parts.lensL.z * 210
        lensLRef.current?.setAttribute('transform', `translate(${(lxL - lzL * 0.3).toFixed(1)} ${(lzL * 0.12).toFixed(1)})`)
        const lxR = rigPose.parts.lensR.x * 180
        const lzR = rigPose.parts.lensR.z * 210
        lensRRef.current?.setAttribute('transform', `translate(${(lxR + lzR * 0.3).toFixed(1)} ${(lzR * 0.12).toFixed(1)})`)
    }

    useImperativeHandle(ref, () => ({ applyPose }), [])

    const initialPose = pose(initialProgress)
    const rimLeft =
        'M540 120 C500 120 475 102 425 89 C345 70 185 70 86 90 Q62 94 64 114 L67 156 C69 168 82 168 87 190 C97 236 96 318 139 349 C174 374 274 382 344 371 C426 358 450 326 472 248 L494 182 Q502 156 540 156'
    const lensLeft =
        'M118 164 C118 134 134 123 165 118 C245 106 352 110 406 125 C442 136 454 155 449 195 C440 261 426 314 381 335 C332 358 219 358 172 339 C131 323 122 262 118 164Z'

    return (
        <svg
            className={className}
            viewBox="0 0 1080 500"
            width="100%"
            height="100%"
            fill="none"
            aria-hidden="true"
            focusable="false"
        >
            <defs>
                <radialGradient id={`${uid}-shadow`}>
                    <stop offset="0%" stopColor="#0B1B2B" stopOpacity="0.45" />
                    <stop offset="60%" stopColor="#0B1B2B" stopOpacity="0.14" />
                    <stop offset="100%" stopColor="#0B1B2B" stopOpacity="0" />
                </radialGradient>
                <linearGradient id={`${uid}-acetate`} x1="0" y1="0" x2="0.18" y2="1">
                    <stop offset="0%" stopColor="#1E354D" />
                    <stop offset="28%" stopColor={frameColor} />
                    <stop offset="72%" stopColor="#07121E" />
                    <stop offset="100%" stopColor="#1B3148" />
                </linearGradient>
                <linearGradient id={`${uid}-brass`} x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#E5BA67" />
                    <stop offset="50%" stopColor="#C8963E" />
                    <stop offset="100%" stopColor="#8D6420" />
                </linearGradient>
                <linearGradient id={`${uid}-lens`} x1="0" y1="0" x2="0.3" y2="1">
                    <stop offset="0%" stopColor={sun ? '#11202F' : '#FFFFFF'} stopOpacity={sun ? '0.88' : '0.42'} />
                    <stop offset="55%" stopColor={sun ? '#0B1B2B' : '#DCE5EE'} stopOpacity={sun ? '0.82' : '0.18'} />
                    <stop offset="100%" stopColor="#0B1B2B" stopOpacity={sun ? '0.9' : '0.26'} />
                </linearGradient>
            </defs>

            <ellipse
                ref={shadowRef}
                cx="540"
                cy="428"
                rx={Math.round(350 * initialPose.shadow.scaleX)}
                ry={Math.round(28 * initialPose.shadow.scaleZ)}
                fill={`url(#${uid}-shadow)`}
                opacity={initialPose.shadow.opacity}
            />

            <g ref={rootRef}>
                <g ref={templeLRef}>
                    <path
                        d="M90 120 C250 112 450 118 725 128 Q795 130 822 160 L888 272 C898 290 878 308 862 288 L804 188 Q776 156 718 156 C460 156 260 148 92 146 Z"
                        fill={`url(#${uid}-acetate)`}
                        stroke="#1E354D"
                        strokeWidth="2"
                    />
                    <path d="M98 133 Q240 137 360 136" stroke={`url(#${uid}-brass)`} strokeWidth="3" opacity="0.85" />
                </g>
                <g ref={templeRRef} transform="translate(1080 0) scale(-1 1)">
                    <path
                        d="M90 120 C250 112 450 118 725 128 Q795 130 822 160 L888 272 C898 290 878 308 862 288 L804 188 Q776 156 718 156 C460 156 260 148 92 146 Z"
                        fill={`url(#${uid}-acetate)`}
                        stroke="#1E354D"
                        strokeWidth="2"
                    />
                    <path d="M98 133 Q240 137 360 136" stroke={`url(#${uid}-brass)`} strokeWidth="3" opacity="0.85" />
                </g>

                <g ref={hingeLRef}>
                    <rect x="76" y="118" width="18" height="24" rx="4" fill={`url(#${uid}-brass)`} />
                </g>
                <g ref={hingeRRef}>
                    <rect x="986" y="118" width="18" height="24" rx="4" fill={`url(#${uid}-brass)`} />
                </g>

                <g ref={padsRef}>
                    <path d="M494 176 Q480 202 492 224" stroke={`url(#${uid}-brass)`} strokeWidth="5" strokeLinecap="round" />
                    <ellipse cx="492" cy="228" rx="12" ry="22" fill="#F7F3EC" fillOpacity="0.8" stroke="#0B1B2B" strokeOpacity="0.25" />
                    <path d="M586 176 Q600 202 588 224" stroke={`url(#${uid}-brass)`} strokeWidth="5" strokeLinecap="round" />
                    <ellipse cx="588" cy="228" rx="12" ry="22" fill="#F7F3EC" fillOpacity="0.8" stroke="#0B1B2B" strokeOpacity="0.25" />
                </g>

                {/* Front */}
                <g>
                    <path d={`${rimLeft}Z ${lensLeft}`} fillRule="evenodd" fill={`url(#${uid}-acetate)`} />
                    <path
                        d={`${rimLeft}Z ${lensLeft}`}
                        fillRule="evenodd"
                        fill={`url(#${uid}-acetate)`}
                        transform="translate(1080 0) scale(-1 1)"
                    />
                    <circle cx="88" cy="126" r="3.5" fill={`url(#${uid}-brass)`} />
                    <circle cx="88" cy="137" r="3.5" fill={`url(#${uid}-brass)`} />
                    <circle cx="992" cy="126" r="3.5" fill={`url(#${uid}-brass)`} />
                    <circle cx="992" cy="137" r="3.5" fill={`url(#${uid}-brass)`} />
                </g>

                {/* Lenses */}
                <g ref={lensLRef}>
                    <path d={lensLeft} fill={`url(#${uid}-lens)`} stroke="#0B1B2B" strokeOpacity="0.32" strokeWidth="3" />
                    <path d="M150 132 L255 122 L190 330 L135 318 Z" fill="#FFFFFF" opacity="0.2" />
                </g>
                <g ref={lensRRef} transform="translate(1080 0) scale(-1 1)">
                    <path d={lensLeft} fill={`url(#${uid}-lens)`} stroke="#0B1B2B" strokeOpacity="0.32" strokeWidth="3" />
                    <path d="M150 132 L255 122 L190 330 L135 318 Z" fill="#FFFFFF" opacity="0.2" />
                </g>
            </g>
        </svg>
    )
})
