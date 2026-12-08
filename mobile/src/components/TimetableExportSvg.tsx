import React, { forwardRef, useMemo } from 'react';
import Svg, {
  ClipPath,
  Defs,
  G,
  Line,
  Path,
  Rect,
  Text as SvgText,
} from 'react-native-svg';
import { Theme } from '../Theme';
import { DEFAULT_TIMETABLE_PALETTE, TimetableEntry } from '../services/CacheService';

export type ExportOrientation = 'horizontal' | 'vertical';

export const HORIZONTAL_SVG_WIDTH = 1280;
export const VERTICAL_SVG_WIDTH = 920;
export const EXPORT_RASTER_SCALE = 3;
const MAX_RASTER_DIM = 4096;
const MAX_RASTER_PIXELS = 14_000_000;

const DAY_SHORT = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
const CANVAS_BG = '#121215';
const BAND_EVEN = '#1A1A21';
const BAND_ODD = '#131318';

const OUTER_PAD_X = 12;
const OUTER_PAD_TOP = 12;
const FOOTER_H = 44;
const OUTER_PAD_BOTTOM = 8;

// Horizontal constants
const H_TIME_AXIS_H = 28;
const H_DAY_COL_W = 54;
const H_SINGLE_LANE_H = 78;
const H_MULTI_LANE_H = 70;
const H_LANE_GAP = 5;
const H_ROW_PAD_Y = 5;
const H_ROW_GAP = 4;

// Vertical constants
const V_DAY_HEADER_H = 34;
const V_TIME_COL_W = 60;
const V_HOUR_H = 114;

interface TimetableExportSvgProps {
  entries: TimetableEntry[];
  orientation?: ExportOrientation;
  width?: number;
  height?: number;
}

/**
 * Strips any 8-digit CSS alpha suffix (`#RRGGBBAA` -> `#RRGGBB`) because
 * Android's native SVG parser treats 8-digit hex strings as `#AARRGGBB`.
 */
function normalizeHex6(color: string | undefined, fallback = Theme.colors.primary): string {
  const raw = (color || fallback).trim();
  if (/^#[0-9a-fA-F]{8}$/.test(raw)) {
    return raw.slice(0, 7);
  }
  if (/^#[0-9a-fA-F]{6}$/.test(raw)) {
    return raw;
  }
  return fallback;
}

function formatAxisHour(hour24: number): string {
  const h = ((hour24 % 24) + 24) % 24;
  if (h === 0) return '12 AM';
  if (h === 12) return '12 PM';
  return h < 12 ? `${h} AM` : `${h - 12} PM`;
}

/**
 * Estimates proportional Roboto pixel width so course names fill available
 * card width cleanly without premature wrapping or right-edge overflow.
 */
function estimateTextWidthPx(text: string, fontSize: number): number {
  let units = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if ('ilIjtfr1|.,:;!\' '.includes(ch)) {
      units += 0.32;
    } else if ('mwMWOQGD'.includes(ch)) {
      units += 0.78;
    } else if (ch >= 'A' && ch <= 'Z') {
      units += 0.64;
    } else if (ch >= '0' && ch <= '9') {
      units += 0.56;
    } else {
      units += 0.51;
    }
  }
  return units * fontSize;
}

function truncateByWidth(text: string, maxWidthPx: number, fontSize: number): string {
  if (maxWidthPx <= fontSize) return '';
  if (estimateTextWidthPx(text, fontSize) <= maxWidthPx) return text;
  let end = text.length;
  while (end > 1 && estimateTextWidthPx(`${text.slice(0, end).trimEnd()}…`, fontSize) > maxWidthPx) {
    end--;
  }
  return `${text.slice(0, end).trimEnd()}…`;
}

function wrapSvgText(
  text: string,
  maxWidthPx: number,
  fontSize: number,
  maxLines: number
): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean || maxLines <= 0 || maxWidthPx <= fontSize) return [];

  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const candidate = current ? `${current} ${word}` : word;
    if (estimateTextWidthPx(candidate, fontSize) <= maxWidthPx) {
      current = candidate;
      continue;
    }

    if (current) {
      if (lines.length + 1 === maxLines) {
        lines.push(truncateByWidth(candidate, maxWidthPx, fontSize));
        return lines;
      }
      lines.push(current);
      current = word;
    } else {
      lines.push(truncateByWidth(word, maxWidthPx, fontSize));
      if (lines.length === maxLines) return lines;
      current = '';
    }
  }

  if (current && lines.length < maxLines) {
    lines.push(truncateByWidth(current, maxWidthPx, fontSize));
  }
  return lines;
}

interface PlacedDayItem {
  entry: TimetableEntry;
  lane: number;
  fullSpan: boolean;
}

function assignDayLanes(dayItems: TimetableEntry[]): {
  placed: PlacedDayItem[];
  laneCount: number;
} {
  const sorted = [...dayItems].sort(
    (a, b) => a.startMinutes - b.startMinutes || a.courseCode.localeCompare(b.courseCode)
  );
  const laneEnds: number[] = [];
  const placed: PlacedDayItem[] = [];

  for (const item of sorted) {
    let assigned = laneEnds.findIndex((endMin) => endMin <= item.startMinutes);
    if (assigned === -1) {
      assigned = laneEnds.length;
      laneEnds.push(item.endMinutes);
    } else {
      laneEnds[assigned] = item.endMinutes;
    }
    const overlaps = sorted.some(
      (other) =>
        other.id !== item.id &&
        other.startMinutes < item.endMinutes &&
        item.startMinutes < other.endMinutes
    );
    placed.push({ entry: item, lane: assigned, fullSpan: !overlaps });
  }

  return { placed, laneCount: Math.max(1, laneEnds.length) };
}

function getCommonBounds(entries: TimetableEntry[]) {
  const activeDays = [0, 1, 2, 3, 4];
  if (entries.some((e) => e.dayIndex === 5)) activeDays.push(5);
  if (entries.some((e) => e.dayIndex === 6)) activeDays.push(6);

  const minStart = entries.length
    ? Math.min(...entries.map((e) => e.startMinutes))
    : 9 * 60;
  const maxEnd = entries.length
    ? Math.max(...entries.map((e) => e.endMinutes))
    : 18 * 60;

  const startHour = Math.max(6, Math.floor(minStart / 60));
  const endHour = Math.max(startHour + 4, Math.min(23, Math.ceil(maxEnd / 60)));
  const startMinute = startHour * 60;
  const endMinute = endHour * 60;
  const totalMinutes = endMinute - startMinute;

  return { activeDays, startHour, endHour, startMinute, endMinute, totalMinutes };
}

export interface DayRowLayout {
  dayIndex: number;
  y: number;
  height: number;
  laneHeight: number;
  laneCount: number;
  items: PlacedDayItem[];
}

export interface DayColLayout {
  dayIndex: number;
  x: number;
  width: number;
  laneCount: number;
  items: PlacedDayItem[];
}

export function computeExportLayout(
  entries: TimetableEntry[],
  orientation: ExportOrientation = 'horizontal'
) {
  const bounds = getCommonBounds(entries);

  if (orientation === 'vertical') {
    const svgWidth =
      bounds.activeDays.length > 5
        ? Math.max(VERTICAL_SVG_WIDTH, 165 * bounds.activeDays.length)
        : VERTICAL_SVG_WIDTH;
    const gridLeft = OUTER_PAD_X + V_TIME_COL_W;
    const gridRight = svgWidth - OUTER_PAD_X;
    const gridWidth = gridRight - gridLeft;
    const dayColW = gridWidth / bounds.activeDays.length;
    const gridTop = OUTER_PAD_TOP + V_DAY_HEADER_H;
    const timelineHeight = (bounds.totalMinutes / 60) * V_HOUR_H;
    const gridBottom = gridTop + timelineHeight;
    const svgHeight = Math.round(gridBottom + FOOTER_H + OUTER_PAD_BOTTOM);

    const cols: DayColLayout[] = bounds.activeDays.map((dayIdx, idx) => {
      const dayItems = entries.filter((e) => e.dayIndex === dayIdx);
      const { placed, laneCount } = assignDayLanes(dayItems);
      return {
        dayIndex: dayIdx,
        x: gridLeft + idx * dayColW,
        width: dayColW,
        laneCount,
        items: placed,
      };
    });

    return {
      orientation: 'vertical' as const,
      svgWidth,
      svgHeight,
      ...bounds,
      gridLeft,
      gridRight,
      gridTop,
      gridBottom,
      timelineSpan: timelineHeight,
      cols,
      rows: [] as DayRowLayout[],
    };
  }

  const gridLeft = OUTER_PAD_X + H_DAY_COL_W;
  const gridRight = HORIZONTAL_SVG_WIDTH - OUTER_PAD_X;
  const timelineWidth = gridRight - gridLeft;
  const gridTop = OUTER_PAD_TOP + H_TIME_AXIS_H;

  let cursorY = gridTop;
  const rows: DayRowLayout[] = [];

  for (const dayIdx of bounds.activeDays) {
    const dayItems = entries.filter((e) => e.dayIndex === dayIdx);
    const { placed, laneCount } = assignDayLanes(dayItems);
    const laneHeight = laneCount === 1 ? H_SINGLE_LANE_H : H_MULTI_LANE_H;
    const rowHeight =
      H_ROW_PAD_Y * 2 + laneCount * laneHeight + (laneCount - 1) * H_LANE_GAP;

    rows.push({
      dayIndex: dayIdx,
      y: cursorY,
      height: rowHeight,
      laneHeight,
      laneCount,
      items: placed,
    });

    cursorY += rowHeight + H_ROW_GAP;
  }

  const gridBottom = cursorY - H_ROW_GAP;
  const svgHeight = Math.round(gridBottom + FOOTER_H + OUTER_PAD_BOTTOM);

  return {
    orientation: 'horizontal' as const,
    svgWidth: HORIZONTAL_SVG_WIDTH,
    svgHeight,
    ...bounds,
    gridLeft,
    gridRight,
    gridTop,
    gridBottom,
    timelineSpan: timelineWidth,
    rows,
    cols: [] as DayColLayout[],
  };
}

/**
 * Computes high-DPI raster pixel dimensions (`~3x` logical vector size)
 * capped safely within Android Bitmap memory bounds.
 */
export function getExportPixelDimensions(svgWidth: number, svgHeight: number) {
  let scale = EXPORT_RASTER_SCALE;
  scale = Math.min(scale, MAX_RASTER_DIM / svgWidth, MAX_RASTER_DIM / svgHeight);
  scale = Math.min(scale, Math.sqrt(MAX_RASTER_PIXELS / (svgWidth * svgHeight)));
  return {
    width: Math.round(svgWidth * scale),
    height: Math.round(svgHeight * scale),
  };
}

function renderEntryBlock(
  entry: TimetableEntry,
  x: number,
  y: number,
  w: number,
  h: number,
  compact: boolean,
  tallRoomy: boolean
) {
  if (entry.type === 'break') {
    const breakFont = tallRoomy ? 15.5 : 15;
    return (
      <G key={entry.id}>
        <Rect
          x={x}
          y={y}
          width={w}
          height={h}
          rx={12}
          fill="#1A1A20"
          stroke="#FFFFFF"
          strokeOpacity={0.13}
          strokeWidth={1}
          strokeDasharray="6 5"
        />
        <SvgText
          x={x + w / 2}
          y={y + h / 2 + 5.5}
          fill="#E2DCFF"
          fontSize={breakFont}
          fontWeight="700"
          textAnchor="middle"
          opacity={0.88}
        >
          {truncateByWidth(entry.courseTitle || 'Break', w - 12, breakFont)}
        </SvgText>
      </G>
    );
  }

  const accent = normalizeHex6(entry.color, DEFAULT_TIMETABLE_PALETTE[0]);
  const padX = tallRoomy && !compact ? 11 : 9;
  const innerW = Math.max(34, w - padX * 2);
  const room = entry.room?.trim() || '';

  const row1CenterY = y + (compact ? 16 : tallRoomy ? 20 : 17);
  const codeFontSize = compact ? 14.5 : tallRoomy ? 17 : 16.5;
  const roomFontSize = compact ? 12.5 : tallRoomy ? 14.5 : 14;

  const roomTextMeasured = room ? estimateTextWidthPx(room, roomFontSize) : 0;
  const roomBadgeW = room
    ? Math.min(72, Math.max(30, Math.round(roomTextMeasured + 13)))
    : 0;
  const showInlineRoom = Boolean(room) && w >= 86;

  const codeAvailW = showInlineRoom
    ? Math.max(26, innerW - roomBadgeW - 4)
    : innerW;
  const codeText = truncateByWidth(
    entry.courseCode || (entry.type === 'custom' ? 'CUSTOM' : 'CLASS'),
    codeAvailW,
    codeFontSize
  );

  // Align Course Code and Lecture Hall around the same cap-height visual centerline
  const codeBaselineY = row1CenterY + codeFontSize * 0.35;
  const roomPillH = compact ? 19 : tallRoomy ? 22 : 21;
  const roomPillY = row1CenterY - roomPillH / 2;
  const roomBaselineY = row1CenterY + roomFontSize * 0.35;

  const titleFontSize = compact ? 14 : tallRoomy ? 16.5 : 15.5;
  const lineStep = compact ? 16.5 : tallRoomy ? 21 : 18.5;
  const titleTopY = row1CenterY + (compact ? 24 : tallRoomy ? 32 : 28);
  const titleLines = wrapSvgText(
    entry.courseTitle || entry.courseCode,
    innerW,
    titleFontSize,
    2
  );

  return (
    <G key={entry.id}>
      <Rect x={x} y={y} width={w} height={h} rx={12} fill="#1C1C23" />
      <Rect
        x={x}
        y={y}
        width={w}
        height={h}
        rx={12}
        fill={accent}
        fillOpacity={0.15}
        stroke={accent}
        strokeOpacity={0.5}
        strokeWidth={1.3}
      />

      <SvgText
        x={x + padX}
        y={codeBaselineY}
        fill={accent}
        fontSize={codeFontSize}
        fontWeight="800"
      >
        {codeText}
      </SvgText>

      {showInlineRoom && (
        <G>
          <Rect
            x={x + w - padX - roomBadgeW}
            y={roomPillY}
            width={roomBadgeW}
            height={roomPillH}
            rx={roomPillH / 2}
            fill="#121216"
            fillOpacity={0.88}
            stroke="#FFFFFF"
            strokeOpacity={0.16}
            strokeWidth={0.9}
          />
          <SvgText
            x={x + w - padX - roomBadgeW / 2}
            y={roomBaselineY}
            fill="#FFFFFF"
            fontSize={roomFontSize}
            fontWeight="800"
            textAnchor="middle"
          >
            {truncateByWidth(room, roomBadgeW - 8, roomFontSize)}
          </SvgText>
        </G>
      )}

      {titleLines.map((line, lIdx) => (
        <SvgText
          key={`${entry.id}-t-${lIdx}`}
          x={x + padX}
          y={titleTopY + lIdx * lineStep}
          fill="#FFFFFF"
          fontSize={titleFontSize}
          fontWeight="600"
        >
          {line}
        </SvgText>
      ))}
    </G>
  );
}

/**
 * Compact, high-DPI SVG timetable card supporting both horizontal (landscape)
 * and vertical (portrait) layouts on a solid obsidian canvas with alternating day bands,
 * aligned code/room headers, 2-line course titles, and a Project_S mortarboard watermark.
 */
const TimetableExportSvg = forwardRef<Svg, TimetableExportSvgProps>(
  ({ entries, orientation = 'horizontal', width, height }, ref) => {
    const layout = useMemo(
      () => computeExportLayout(entries, orientation),
      [entries, orientation]
    );
    const renderW = width ?? layout.svgWidth;
    const renderH = height ?? layout.svgHeight;

    const hourMarks = useMemo(() => {
      const list: number[] = [];
      for (let h = layout.startHour; h <= layout.endHour; h++) {
        list.push(h);
      }
      return list;
    }, [layout.startHour, layout.endHour]);

    const footerCenterY = layout.gridBottom + FOOTER_H / 2 + 2;
    const wmWidth = 132;
    const wmStartX = layout.svgWidth / 2 - wmWidth / 2;

    const coordForMinute = (mins: number, origin: number) =>
      origin +
      ((Math.max(layout.startMinute, Math.min(layout.endMinute, mins)) - layout.startMinute) /
        layout.totalMinutes) *
        layout.timelineSpan;

    return (
      <Svg
        ref={ref}
        width={renderW}
        height={renderH}
        viewBox={`0 0 ${layout.svgWidth} ${layout.svgHeight}`}
      >
        <Defs>
          <ClipPath id="gridClip">
            <Rect
              x={OUTER_PAD_X}
              y={layout.gridTop}
              width={layout.svgWidth - OUTER_PAD_X * 2}
              height={layout.gridBottom - layout.gridTop}
              rx={16}
              ry={16}
            />
          </ClipPath>
        </Defs>

        {/* Solid Single-Color Background */}
        <Rect
          x={0}
          y={0}
          width={layout.svgWidth}
          height={layout.svgHeight}
          fill={CANVAS_BG}
        />

        {layout.orientation === 'vertical' ? (
          <>
            {/* Top Day Column Headers */}
            {layout.cols.map((col) => (
              <SvgText
                key={`hdr-day-${col.dayIndex}`}
                x={col.x + col.width / 2}
                y={layout.gridTop - 11}
                fill="#FFFFFF"
                fontSize={18}
                fontWeight="800"
                letterSpacing={0.6}
                textAnchor="middle"
              >
                {DAY_SHORT[col.dayIndex]}
              </SvgText>
            ))}

            {/* Alternating Day Column Shade Bands */}
            <G clipPath="url(#gridClip)">
              <Rect
                x={OUTER_PAD_X}
                y={layout.gridTop}
                width={V_TIME_COL_W}
                height={layout.gridBottom - layout.gridTop}
                fill={CANVAS_BG}
              />
              {layout.cols.map((col, idx) => (
                <Rect
                  key={`col-band-${col.dayIndex}`}
                  x={col.x}
                  y={layout.gridTop}
                  width={col.width}
                  height={layout.gridBottom - layout.gridTop}
                  fill={idx % 2 === 0 ? BAND_EVEN : BAND_ODD}
                />
              ))}
            </G>

            {/* Grid Border Outline */}
            <Rect
              x={OUTER_PAD_X}
              y={layout.gridTop}
              width={layout.svgWidth - OUTER_PAD_X * 2}
              height={layout.gridBottom - layout.gridTop}
              rx={16}
              ry={16}
              fill="none"
              stroke="#FFFFFF"
              strokeOpacity={0.09}
              strokeWidth={1.2}
            />

            {/* Time Column Divider & Day Separators */}
            <Line
              x1={layout.gridLeft}
              y1={layout.gridTop}
              x2={layout.gridLeft}
              y2={layout.gridBottom}
              stroke="#FFFFFF"
              strokeOpacity={0.08}
              strokeWidth={1}
            />
            {layout.cols.slice(1).map((col) => (
              <Line
                key={`col-sep-${col.dayIndex}`}
                x1={col.x}
                y1={layout.gridTop}
                x2={col.x}
                y2={layout.gridBottom}
                stroke="#FFFFFF"
                strokeOpacity={0.065}
                strokeWidth={1}
              />
            ))}

            {/* Horizontal Dashed Hour Lines & Left Time Axis Labels */}
            {hourMarks.map((h, idx) => {
              const y = coordForMinute(h * 60, layout.gridTop);
              const isFirst = idx === 0;
              const isLast = idx === hourMarks.length - 1;
              const labelY = isFirst ? y + 17 : isLast ? y - 5 : y + 5;
              return (
                <G key={`v-hour-${h}`}>
                  {!isFirst && !isLast && (
                    <Line
                      x1={layout.gridLeft}
                      y1={y}
                      x2={layout.gridRight}
                      y2={y}
                      stroke="#FFFFFF"
                      strokeOpacity={0.06}
                      strokeWidth={1}
                      strokeDasharray="4 6"
                    />
                  )}
                  <SvgText
                    x={layout.gridLeft - 9}
                    y={labelY}
                    fill="#B8B8C2"
                    fontSize={14}
                    fontWeight="700"
                    textAnchor="end"
                  >
                    {formatAxisHour(h)}
                  </SvgText>
                </G>
              );
            })}

            {/* Vertical Cards */}
            {layout.cols.map((col) =>
              col.items.map(({ entry, lane, fullSpan }) => {
                const rawTop = coordForMinute(entry.startMinutes, layout.gridTop);
                const rawBottom = coordForMinute(entry.endMinutes, layout.gridTop);
                const y = rawTop + 2.5;
                const h = Math.max(54, rawBottom - rawTop - 5);
                const splitSubCol = col.laneCount > 1 && !fullSpan;
                const padSide = 3;
                const innerGap = 4;
                const subW = splitSubCol
                  ? (col.width - padSide * 2 - (col.laneCount - 1) * innerGap) / col.laneCount
                  : col.width - padSide * 2;
                const x = splitSubCol
                  ? col.x + padSide + lane * (subW + innerGap)
                  : col.x + padSide;

                return renderEntryBlock(entry, x, y, subW, h, splitSubCol, true);
              })
            )}
          </>
        ) : (
          <>
            {/* Top Hour Labels */}
            {hourMarks.map((h) => {
              const x = coordForMinute(h * 60, layout.gridLeft);
              const isLast = h === layout.endHour;
              return (
                <SvgText
                  key={`hdr-time-${h}`}
                  x={isLast ? x - 6 : x + 3}
                  y={layout.gridTop - 9}
                  fill="#B8B8C2"
                  fontSize={15}
                  fontWeight="700"
                  textAnchor={isLast ? 'end' : 'start'}
                >
                  {formatAxisHour(h)}
                </SvgText>
              );
            })}

            {/* Alternating Day Row Shade Bands */}
            <G clipPath="url(#gridClip)">
              {layout.rows.map((row, idx) => {
                const topEdge = idx === 0 ? row.y : row.y - H_ROW_GAP / 2;
                const bottomEdge =
                  idx === layout.rows.length - 1
                    ? row.y + row.height
                    : row.y + row.height + H_ROW_GAP / 2;
                return (
                  <Rect
                    key={`row-band-${row.dayIndex}`}
                    x={OUTER_PAD_X}
                    y={topEdge}
                    width={layout.svgWidth - OUTER_PAD_X * 2}
                    height={bottomEdge - topEdge}
                    fill={idx % 2 === 0 ? BAND_EVEN : BAND_ODD}
                  />
                );
              })}
            </G>

            {/* Grid Outline Border */}
            <Rect
              x={OUTER_PAD_X}
              y={layout.gridTop}
              width={layout.svgWidth - OUTER_PAD_X * 2}
              height={layout.gridBottom - layout.gridTop}
              rx={16}
              ry={16}
              fill="none"
              stroke="#FFFFFF"
              strokeOpacity={0.09}
              strokeWidth={1.2}
            />

            <Line
              x1={layout.gridLeft}
              y1={layout.gridTop}
              x2={layout.gridLeft}
              y2={layout.gridBottom}
              stroke="#FFFFFF"
              strokeOpacity={0.08}
              strokeWidth={1}
            />

            {hourMarks.slice(1, -1).map((h) => {
              const x = coordForMinute(h * 60, layout.gridLeft);
              return (
                <Line
                  key={`grid-vline-${h}`}
                  x1={x}
                  y1={layout.gridTop}
                  x2={x}
                  y2={layout.gridBottom}
                  stroke="#FFFFFF"
                  strokeOpacity={0.06}
                  strokeWidth={1}
                  strokeDasharray="4 6"
                />
              );
            })}

            {layout.rows.slice(1).map((row) => (
              <Line
                key={`row-sep-${row.dayIndex}`}
                x1={OUTER_PAD_X}
                y1={row.y - H_ROW_GAP / 2}
                x2={layout.gridRight}
                y2={row.y - H_ROW_GAP / 2}
                stroke="#FFFFFF"
                strokeOpacity={0.065}
                strokeWidth={1}
              />
            ))}

            {/* Day Labels + Horizontal Cards */}
            {layout.rows.map((row) => {
              const rowCenterY = row.y + row.height / 2;
              return (
                <G key={`day-${row.dayIndex}`}>
                  <SvgText
                    x={OUTER_PAD_X + H_DAY_COL_W / 2}
                    y={rowCenterY + 6.5}
                    fill="#FFFFFF"
                    fontSize={19}
                    fontWeight="800"
                    letterSpacing={0.6}
                    textAnchor="middle"
                  >
                    {DAY_SHORT[row.dayIndex]}
                  </SvgText>

                  {row.items.map(({ entry, lane, fullSpan }) => {
                    const rawLeft = coordForMinute(entry.startMinutes, layout.gridLeft);
                    const rawRight = coordForMinute(entry.endMinutes, layout.gridLeft);
                    const x = rawLeft + 2;
                    const w = Math.max(72, rawRight - rawLeft - 4);
                    const isMultiLaneCard = row.laneCount > 1 && !fullSpan;
                    const y = isMultiLaneCard
                      ? row.y + H_ROW_PAD_Y + lane * (row.laneHeight + H_LANE_GAP)
                      : row.y + H_ROW_PAD_Y;
                    const h = isMultiLaneCard
                      ? row.laneHeight
                      : row.height - H_ROW_PAD_Y * 2;

                    return renderEntryBlock(entry, x, y, w, h, isMultiLaneCard, false);
                  })}
                </G>
              );
            })}
          </>
        )}

        {/* Prominent Bottom Watermark: MortarboardLogo + Project_S */}
        <G>
          <G transform={`translate(${wmStartX - 8}, ${footerCenterY - 23}) scale(${46 / 512})`}>
            <G transform="translate(86, 138) scale(0.66)" fill={Theme.colors.primary}>
              <Path d="M 250 21.8 Q 257.5 18.5 265 21.8 L 489 115.6 Q 498 119.5 498 124.5 Q 498 129.5 489 133.4 L 449 151 L 449 232.5 A 18.5 18.5 0 0 1 450.5 265.5 L 463.5 324.5 C 465 332 454 338 441.5 338 C 429 338 418 332 419.5 324.5 L 432.5 265.5 A 18.5 18.5 0 0 1 434 232.5 L 434.0 156.6 Q 434.0 152.6 430.3 151.0 L 286.6 87.5 A 12.61 12.61 0 0 0 276.4 110.6 L 402.7 166.4 L 265 227.2 Q 257.5 230.5 250 227.2 L 26 133.4 Q 17 129.5 17 124.5 Q 17 119.5 26 115.6 L 81.1 96.4 L 228.4 161.5 A 12.61 12.61 0 0 0 238.6 138.4 L 112.3 82.6 Z" />
              <Path d="M 123 193.8 L 123 260 A 135 56 0 0 0 393 260 L 393 193.5 L 263 249.5 Q 257.5 251.5 252 249.2 Z" />
            </G>
          </G>
          <SvgText
            x={wmStartX + 37}
            y={footerCenterY + 6}
            fill="#E2DCFF"
            fontSize={17}
            fontWeight="800"
            letterSpacing={0.6}
            opacity={0.9}
          >
            Project_S
          </SvgText>
        </G>
      </Svg>
    );
  }
);

export default TimetableExportSvg;
