import React, { forwardRef, useMemo, useRef, useState } from 'react';
import { LayoutChangeEvent } from 'react-native';
import Svg, {
  ClipPath,
  Defs,
  G,
  Image as SvgImage,
  Line,
  LinearGradient as SvgLinearGradient,
  Path,
  Rect,
  Stop,
  Text as SvgText,
} from 'react-native-svg';
import { Theme } from '../Theme';
import { IISERB_CREST_DATA_URI } from '../assets/iiserbCrest';
import { ProfileData, StudentIdCardPrefs } from '../services/CacheService';
import { encodeCode128 } from '../utils/Code128';
import {
  formatIdDisplayName,
  getIdCardDimensions,
  ID_BOTH_GAP,
  ID_CARD_H,
  ID_CARD_W,
  ID_EXPORT_SCALE,
  IdCardSide,
  resolveIdProgramLabel,
} from '../utils/studentIdHelpers';

export {
  formatIdDisplayName,
  getIdCardDimensions,
  ID_BOTH_GAP,
  ID_CARD_H,
  ID_CARD_W,
  ID_EXPORT_SCALE,
  IdCardSide,
  resolveIdProgramLabel,
};

const ID_CARD_COLORS = Theme.palettes.idCard;
const GREEN_STRIPE = ID_CARD_COLORS.greenStripe;
const HEADER_BLUE = ID_CARD_COLORS.headerBlue;
const HEADER_RED = ID_CARD_COLORS.headerRed;
const WORDMARK_BLUE = ID_CARD_COLORS.wordmarkBlue;
const BODY_DARK = ID_CARD_COLORS.bodyDark;
const MUTED_TEXT = ID_CARD_COLORS.mutedText;

const HEADER_X1 = 232;
const HEADER_X2 = 968;
const HEADER_SPAN = HEADER_X2 - HEADER_X1;
const HEADER_CX = (HEADER_X1 + HEADER_X2) / 2;
const STRIPE_X = 22;
const STRIPE_W = 20;
const STRIPE_Y = 0;
const STRIPE_H = ID_CARD_H;
const CARD_FONT = 'sans-serif';

interface HeaderSpanBox {
  x: number;
  width: number;
}

interface HeaderAlignment {
  hiScale: number;
  hiDx: number;
  enScale: number;
  enDx: number;
}

// Cached across card instances once on-device native font bounds are measured
let cachedHeaderAlignment: HeaderAlignment | null = null;

const clampScale = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, value));

interface StudentIdCardSvgProps {
  profile: ProfileData;
  prefs: StudentIdCardPrefs;
  side: IdCardSide;
  width: number;
  height: number;
  idPrefix?: string;
}

const CARD_RX = Theme.radii.idCard;

const CardFrontLayer = ({
  profile,
  prefs,
  idPrefix,
  yOffset = 0,
}: {
  profile: ProfileData;
  prefs: StudentIdCardPrefs;
  idPrefix: string;
  yOffset?: number;
}) => {
  const displayName = formatIdDisplayName(profile.name);
  const programText = resolveIdProgramLabel(profile);
  const dobText = profile.dob || 'Sync profile to fill';
  const validUptoText =
    prefs.validUptoMode === 'blank' ? '' : 'Refer original ID';
  const photoUri = profile.photoBase64 || profile.photoUrl;

  const nameFontSize =
    displayName.length > 34 ? 21 : displayName.length > 26 ? 25 : 30;
  const progFontSize = programText.length > 24 ? 25 : 30;

  const [headerAlign, setHeaderAlign] = useState<HeaderAlignment | null>(
    () => cachedHeaderAlignment
  );
  const rawMeasuresRef = useRef<{
    span?: HeaderSpanBox;
    hi?: HeaderSpanBox;
    en?: HeaderSpanBox;
  }>({});

  const tryCommitHeaderAlignment = () => {
    if (headerAlign || cachedHeaderAlignment) return;
    const { span, hi, en } = rawMeasuresRef.current;
    if (!span || !hi || !en || span.width <= 10 || hi.width <= 10 || en.width <= 10) {
      return;
    }
    const spanCenter = span.x + span.width / 2;
    const svgPerDip = HEADER_SPAN / span.width;
    const next: HeaderAlignment = {
      hiScale: clampScale(span.width / hi.width, 0.75, 1.6),
      hiDx: (spanCenter - (hi.x + hi.width / 2)) * svgPerDip,
      enScale: clampScale(span.width / en.width, 0.75, 1.4),
      enDx: (spanCenter - (en.x + en.width / 2)) * svgPerDip,
    };
    cachedHeaderAlignment = next;
    setHeaderAlign(next);
  };

  const handleSpanLayout = (e: LayoutChangeEvent) => {
    const { x, width } = e.nativeEvent.layout;
    rawMeasuresRef.current.span = { x, width };
    tryCommitHeaderAlignment();
  };

  const handleHindiLayout = (e: LayoutChangeEvent) => {
    const { x, width } = e.nativeEvent.layout;
    rawMeasuresRef.current.hi = { x, width };
    tryCommitHeaderAlignment();
  };

  const handleEnglishLayout = (e: LayoutChangeEvent) => {
    const { x, width } = e.nativeEvent.layout;
    rawMeasuresRef.current.en = { x, width };
    tryCommitHeaderAlignment();
  };

  const hiTransform = headerAlign
    ? `translate(${HEADER_CX}, 60) scale(${headerAlign.hiScale.toFixed(4)}, 1) translate(${-(
        HEADER_CX - headerAlign.hiDx
      ).toFixed(2)}, -60)`
    : undefined;

  const enTransform = headerAlign
    ? `translate(${HEADER_CX}, 102) scale(${headerAlign.enScale.toFixed(4)}, 1) translate(${-(
        HEADER_CX - headerAlign.enDx
      ).toFixed(2)}, -102)`
    : undefined;

  return (
    <G transform={`translate(0, ${yOffset})`}>
      <G clipPath={`url(#${idPrefix}_front_clip)`}>
        {/* PVC Card Background */}
        <Rect
          x={0}
          y={0}
          width={ID_CARD_W}
          height={ID_CARD_H}
          fill={`url(#${idPrefix}_card_bg)`}
        />

        {/* Left Emerald Vertical Accent Stripe (inset slightly from left edge, full height) */}
        <Rect
          x={STRIPE_X}
          y={STRIPE_Y}
          width={STRIPE_W}
          height={STRIPE_H}
          fill={GREEN_STRIPE}
        />

        {/* Vertical Roll Number next to green bar */}
        <SvgText
          x={76}
          y={374}
          transform="rotate(-90 76 374)"
          fill={BODY_DARK}
          fontFamily={CARD_FONT}
          fontSize={31}
          fontWeight="400"
          textAnchor="middle"
        >
          {`Roll No. : ${profile.roll || '—'}`}
        </SvgText>

        {/* IISER Bhopal Official Crest */}
        <SvgImage
          href={{ uri: IISERB_CREST_DATA_URI }}
          x={56}
          y={18}
          width={144}
          height={144}
          preserveAspectRatio="xMidYMid meet"
        />

        {/* Top Bilingual Institute Header (measured & stretched via SVG transform for identical span) */}
        <G transform={hiTransform}>
          <SvgText
            x={HEADER_CX}
            y={60}
            fill={HEADER_BLUE}
            fontFamily={CARD_FONT}
            fontSize={33}
            fontWeight="600"
            textAnchor="middle"
            onLayout={headerAlign ? undefined : handleHindiLayout}
          >
            भारतीय विज्ञान शिक्षा एवं अनुसंधान संस्थान भोपाल
          </SvgText>
        </G>
        <G transform={enTransform}>
          <SvgText
            x={HEADER_CX}
            y={102}
            fill={HEADER_RED}
            fontFamily={CARD_FONT}
            fontSize={28}
            fontWeight="600"
            textAnchor="middle"
            onLayout={headerAlign ? undefined : handleEnglishLayout}
          >
            Indian Institute of Science Education and Research Bhopal
          </SvgText>
        </G>
        <SvgText
          x={HEADER_CX}
          y={138}
          fill={HEADER_RED}
          fontFamily={CARD_FONT}
          fontSize={24}
          fontWeight="600"
          textAnchor="middle"
        >
          भारत सरकार - Govt. of India
        </SvgText>

        {/* Horizontal Divider & invisible target-span reference rect matching Institute Header span */}
        <Rect
          x={HEADER_X1}
          y={160}
          width={HEADER_SPAN}
          height={8}
          fill="transparent"
          onLayout={headerAlign ? undefined : handleSpanLayout}
        />
        <Line
          x1={HEADER_X1}
          y1={164}
          x2={HEADER_X2}
          y2={164}
          stroke={ID_CARD_COLORS.neutral}
          strokeWidth={1.6}
        />

        {/* Borderless Passport Photo */}
        {photoUri ? (
          <SvgImage
            href={{ uri: photoUri }}
            x={102}
            y={244}
            width={206}
            height={248}
            preserveAspectRatio="xMidYMid slice"
          />
        ) : (
          <G>
            <Rect x={102} y={244} width={206} height={248} fill={ID_CARD_COLORS.placeholder} />
            <Rect x={172} y={292} width={66} height={66} rx={33} fill={ID_CARD_COLORS.neutral} />
            <Path
              d="M142 454 C142 400, 268 400, 268 454 Z"
              fill={ID_CARD_COLORS.neutral}
            />
          </G>
        )}

        {/* Aligned Details Table (lowered to align across full portrait height, crisp 400 weight) */}
        {/* Row 1: Name */}
        <SvgText x={328} y={282} fill={BODY_DARK} fontFamily={CARD_FONT} fontSize={30} fontWeight="400">
          Name
        </SvgText>
        <SvgText x={524} y={282} fill={BODY_DARK} fontFamily={CARD_FONT} fontSize={30} fontWeight="400">
          :
        </SvgText>
        <SvgText
          x={542}
          y={282}
          fill={ID_CARD_COLORS.heading}
          fontFamily={CARD_FONT}
          fontSize={nameFontSize}
          fontWeight="400"
        >
          {displayName}
        </SvgText>

        {/* Row 2: Program */}
        <SvgText x={328} y={346} fill={BODY_DARK} fontFamily={CARD_FONT} fontSize={30} fontWeight="400">
          Program
        </SvgText>
        <SvgText x={524} y={346} fill={BODY_DARK} fontFamily={CARD_FONT} fontSize={30} fontWeight="400">
          :
        </SvgText>
        <SvgText
          x={542}
          y={346}
          fill={ID_CARD_COLORS.heading}
          fontFamily={CARD_FONT}
          fontSize={progFontSize}
          fontWeight="400"
        >
          {programText}
        </SvgText>

        {/* Row 3: Valid Upto */}
        <SvgText x={328} y={410} fill={BODY_DARK} fontFamily={CARD_FONT} fontSize={30} fontWeight="400">
          Valid Upto
        </SvgText>
        <SvgText x={524} y={410} fill={BODY_DARK} fontFamily={CARD_FONT} fontSize={30} fontWeight="400">
          :
        </SvgText>
        {validUptoText ? (
          <SvgText
            x={542}
            y={410}
            fill={MUTED_TEXT}
            fontFamily={CARD_FONT}
            fontSize={26}
            fontStyle="italic"
            fontWeight="400"
          >
            {validUptoText}
          </SvgText>
        ) : (
          <Line
            x1={542}
            y1={414}
            x2={804}
            y2={414}
            stroke={ID_CARD_COLORS.border}
            strokeWidth={1.5}
            strokeDasharray="6 4"
          />
        )}

        {/* Row 4: Date of Birth */}
        <SvgText x={328} y={474} fill={BODY_DARK} fontFamily={CARD_FONT} fontSize={30} fontWeight="400">
          Date of Birth
        </SvgText>
        <SvgText x={524} y={474} fill={BODY_DARK} fontFamily={CARD_FONT} fontSize={30} fontWeight="400">
          :
        </SvgText>
        <SvgText
          x={542}
          y={474}
          fill={profile.dob ? ID_CARD_COLORS.heading : MUTED_TEXT}
          fontFamily={CARD_FONT}
          fontSize={profile.dob ? 30 : 24}
          fontStyle={profile.dob ? 'normal' : 'italic'}
          fontWeight="400"
        >
          {dobText}
        </SvgText>

        {/* Student Drawn Signature (lower-left slot below photo, no separator rule) */}
        {prefs.signaturePaths.length > 0 && (
          <G transform="translate(132, 496)">
            {prefs.signaturePaths.map((d, idx) => (
              <Path
                key={`sig-${idx}`}
                d={d}
                fill="none"
                stroke={ID_CARD_COLORS.inkBlue}
                strokeWidth={3.2}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ))}
          </G>
        )}
        <SvgText
          x={236}
          y={608}
          fill={BODY_DARK}
          fontFamily={CARD_FONT}
          fontSize={27}
          fontWeight="400"
          textAnchor="middle"
        >
          Signature
        </SvgText>

        {/* Authority Label (never fabricates handwritten signature ink, no separator rule) */}
        <SvgText
          x={768}
          y={566}
          fill={ID_CARD_COLORS.neutral}
          fontFamily={CARD_FONT}
          fontSize={16}
          fontStyle="italic"
          textAnchor="middle"
        >
          Digital Reference Copy
        </SvgText>
        <SvgText
          x={768}
          y={608}
          fill={BODY_DARK}
          fontFamily={CARD_FONT}
          fontSize={27}
          fontWeight="400"
          textAnchor="middle"
        >
          Dean, Academic Affairs
        </SvgText>
      </G>

      {/* Crisp Outer Card Border */}
      <Rect
        x={0.75}
        y={0.75}
        width={ID_CARD_W - 1.5}
        height={ID_CARD_H - 1.5}
        rx={CARD_RX}
        fill="none"
        stroke={ID_CARD_COLORS.border}
        strokeWidth={1.5}
      />
    </G>
  );
};

const CardBackLayer = ({
  profile,
  idPrefix,
  yOffset = 0,
}: {
  profile: ProfileData;
  idPrefix: string;
  yOffset?: number;
}) => {
  const bloodText = profile.bloodGroup || 'Sync profile';
  const emergencyText = profile.emergencyContact || 'Sync profile to fill';

  const encoded = useMemo(() => encodeCode128(profile.roll || '0'), [profile.roll]);
  const barcodeBoxW = 290;
  const barcodeBoxH = 104;
  const barcodeBoxX = 674;
  const barcodeBoxY = 268;
  const moduleW = (barcodeBoxW - 24) / encoded.totalModules;
  const barStartX = barcodeBoxX + 12;

  return (
    <G transform={`translate(0, ${yOffset})`}>
      <G clipPath={`url(#${idPrefix}_back_clip)`}>
        {/* PVC Card Background */}
        <Rect
          x={0}
          y={0}
          width={ID_CARD_W}
          height={ID_CARD_H}
          fill={`url(#${idPrefix}_card_bg)`}
        />

        {/* Left Emerald Green Stripe (inset slightly from left edge, full height) */}
        <Rect
          x={STRIPE_X}
          y={STRIPE_Y}
          width={STRIPE_W}
          height={STRIPE_H}
          fill={GREEN_STRIPE}
        />

        {/* Top-Left Blood Group & Emergency Contact */}
        <SvgText x={76} y={80} fill={BODY_DARK} fontFamily={CARD_FONT} fontSize={27} fontWeight="400">
          {`Blood Group : ${bloodText}`}
        </SvgText>
        <SvgText x={76} y={132} fill={BODY_DARK} fontFamily={CARD_FONT} fontSize={26} fontWeight="400">
          Emergency Contact No.:
        </SvgText>
        <SvgText
          x={76}
          y={186}
          fill={profile.emergencyContact ? ID_CARD_COLORS.heading : MUTED_TEXT}
          fontFamily={CARD_FONT}
          fontSize={profile.emergencyContact ? 27 : 22}
          fontStyle={profile.emergencyContact ? 'normal' : 'italic'}
          fontWeight="400"
        >
          {emergencyText}
        </SvgText>

        {/* Top-Right IISERB Wordmark & Website */}
        <SvgText
          x={964}
          y={96}
          fill={WORDMARK_BLUE}
          fontFamily={CARD_FONT}
          fontSize={70}
          fontWeight="700"
          textAnchor="end"
          letterSpacing={-2}
        >
          IISERB
        </SvgText>
        <SvgText
          x={964}
          y={136}
          fill={HEADER_BLUE}
          fontFamily={CARD_FONT}
          fontSize={24}
          fontWeight="400"
          textAnchor="end"
        >
          www.iiserb.ac.in
        </SvgText>
        <SvgText
          x={964}
          y={170}
          fill={HEADER_BLUE}
          fontFamily={CARD_FONT}
          fontSize={24}
          fontWeight="400"
          textAnchor="end"
        >
          Tel: 0755 2692315
        </SvgText>

        {/* Vector Code 128 Barcode */}
        <Rect
          x={barcodeBoxX}
          y={barcodeBoxY - 6}
          width={barcodeBoxW}
          height={barcodeBoxH + 12}
          fill={ID_CARD_COLORS.white}
          rx={4}
        />
        {encoded.bars.map((bar, idx) => (
          <Rect
            key={`b-${idx}`}
            x={barStartX + bar.x * moduleW}
            y={barcodeBoxY}
            width={bar.width * moduleW}
            height={barcodeBoxH}
            fill={ID_CARD_COLORS.heading}
          />
        ))}

        {/* Bottom Return Address (lowered and spanning full card width) */}
        <SvgText x={76} y={468} fill={ID_CARD_COLORS.addressLead} fontFamily={CARD_FONT} fontSize={23} fontWeight="400">
          If found, please return to:
        </SvgText>
        <SvgText x={76} y={524} fill={ID_CARD_COLORS.heading} fontFamily={CARD_FONT} fontSize={24} fontWeight="400">
          Office, Academic Affairs
        </SvgText>
        <SvgText x={76} y={562} fill={BODY_DARK} fontFamily={CARD_FONT} fontSize={24} fontWeight="400">
          Indian Institute of Science Education and Research Bhopal
        </SvgText>
        <SvgText
          x={76}
          y={600}
          textLength={888}
          lengthAdjust="spacingAndGlyphs"
          fill={BODY_DARK}
          fontFamily={CARD_FONT}
          fontSize={24}
          fontWeight="400"
        >
          Bhopal Bypass Road, Bhauri, Bhopal - 462 066, Madhya Pradesh, INDIA
        </SvgText>
      </G>

      {/* Crisp Outer Card Border */}
      <Rect
        x={0.75}
        y={0.75}
        width={ID_CARD_W - 1.5}
        height={ID_CARD_H - 1.5}
        rx={CARD_RX}
        fill="none"
        stroke={ID_CARD_COLORS.border}
        strokeWidth={1.5}
      />
    </G>
  );
};

const StudentIdCardSvg = forwardRef<Svg, StudentIdCardSvgProps>(
  ({ profile, prefs, side, width, height, idPrefix = 'idcard' }, ref) => {
    const { viewWidth, viewHeight } = getIdCardDimensions(side);

    return (
      <Svg
        ref={ref}
        width={width}
        height={height}
        viewBox={`0 0 ${viewWidth} ${viewHeight}`}
      >
        <Defs>
          <SvgLinearGradient
            id={`${idPrefix}_card_bg`}
            x1="0"
            y1="0"
            x2="1"
            y2="1"
          >
            <Stop offset="0%" stopColor={ID_CARD_COLORS.white} />
            <Stop offset="55%" stopColor={ID_CARD_COLORS.bgMid} />
            <Stop offset="100%" stopColor={ID_CARD_COLORS.bgEnd} />
          </SvgLinearGradient>

          <ClipPath id={`${idPrefix}_front_clip`}>
            <Rect x={0} y={0} width={ID_CARD_W} height={ID_CARD_H} rx={CARD_RX} />
          </ClipPath>

          <ClipPath id={`${idPrefix}_back_clip`}>
            <Rect x={0} y={0} width={ID_CARD_W} height={ID_CARD_H} rx={CARD_RX} />
          </ClipPath>
        </Defs>

        {side === 'front' && (
          <CardFrontLayer profile={profile} prefs={prefs} idPrefix={idPrefix} />
        )}
        {side === 'back' && (
          <CardBackLayer profile={profile} idPrefix={idPrefix} />
        )}
        {side === 'both' && (
          <>
            <CardFrontLayer
              profile={profile}
              prefs={prefs}
              idPrefix={idPrefix}
              yOffset={0}
            />
            <CardBackLayer
              profile={profile}
              idPrefix={idPrefix}
              yOffset={ID_CARD_H + ID_BOTH_GAP}
            />
          </>
        )}
      </Svg>
    );
  }
);

StudentIdCardSvg.displayName = 'StudentIdCardSvg';

export default React.memo(StudentIdCardSvg);
