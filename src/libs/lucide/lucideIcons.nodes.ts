import type { IconNode } from 'lucide-react';
import type { IconName } from 'lucide-react/dynamic.js';

/**
 * Every canonical Lucide icon node in one payload.
 *
 * The icon picker renders up to ~2000 cells, and lucide ships one chunk per
 * icon, so per-icon loading costs one request each (~539B on the wire) — over
 * a full scroll that is ~2000 requests and ~1MB. This bundle is a single
 * lazily-imported chunk, so the picker pays one request instead. Feed tabs
 * keep the per-icon path: they render a handful of icons and must not pull
 * the whole set.
 *
 * Generated artifact. Regenerate after a lucide upgrade as described in
 * `docs/components.md` (Data-driven Lucide icons).
 */
export const LUCIDE_ICON_NODES: Readonly<Partial<Record<IconName, IconNode>>> = {
  'a-arrow-down': [
    ['path', { d: 'm14 12 4 4 4-4', key: 'buelq4' }],
    ['path', { d: 'M18 16V7', key: 'ty0viw' }],
    ['path', { d: 'm2 16 4.039-9.69a.5.5 0 0 1 .923 0L11 16', key: 'd5nyq2' }],
    ['path', { d: 'M3.304 13h6.392', key: '1q3zxz' }],
  ],
  'a-arrow-up': [
    ['path', { d: 'm14 11 4-4 4 4', key: '1pu57t' }],
    ['path', { d: 'M18 16V7', key: 'ty0viw' }],
    ['path', { d: 'm2 16 4.039-9.69a.5.5 0 0 1 .923 0L11 16', key: 'd5nyq2' }],
    ['path', { d: 'M3.304 13h6.392', key: '1q3zxz' }],
  ],
  'a-large-small': [
    ['path', { d: 'm15 16 2.536-7.328a1.02 1.02 1 0 1 1.928 0L22 16', key: 'xik6mr' }],
    ['path', { d: 'M15.697 14h5.606', key: '1stdlc' }],
    ['path', { d: 'm2 16 4.039-9.69a.5.5 0 0 1 .923 0L11 16', key: 'd5nyq2' }],
    ['path', { d: 'M3.304 13h6.392', key: '1q3zxz' }],
  ],
  activity: [
    [
      'path',
      {
        d: 'M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2',
        key: '169zse',
      },
    ],
  ],
  ad: [
    ['path', { d: 'M10 13H6', key: '18d9xh' }],
    ['path', { d: 'M10 15v-4a2 2 0 0 0-4 0v4', key: 'ss28p3' }],
    [
      'path',
      {
        d: 'M14 14.5a.5.5 0 0 0 .5.5h1a2.5 2.5 0 0 0 2.5-2.5v-1A2.5 2.5 0 0 0 15.5 9h-1a.5.5 0 0 0-.5.5z',
        key: 'b3f847',
      },
    ],
    ['rect', { x: '2', y: '5', width: '20', height: '14', rx: '2', key: 'qneu4z' }],
  ],
  'air-vent': [
    ['path', { d: 'M18 17.5a2.5 2.5 0 1 1-4 2.03V12', key: 'yd12zl' }],
    ['path', { d: 'M6 12H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2', key: 'larmp2' }],
    ['path', { d: 'M6 8h12', key: '6g4wlu' }],
    ['path', { d: 'M6.6 15.572A2 2 0 1 0 10 17v-5', key: '1x1kqn' }],
  ],
  airplay: [
    ['path', { d: 'M5 17H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-1', key: 'ns4c3b' }],
    ['path', { d: 'm12 15 5 6H7Z', key: '14qnn2' }],
  ],
  'alarm-clock-check': [
    ['circle', { cx: '12', cy: '13', r: '8', key: '3y4lt7' }],
    ['path', { d: 'M5 3 2 6', key: '18tl5t' }],
    ['path', { d: 'm22 6-3-3', key: '1opdir' }],
    ['path', { d: 'M6.38 18.7 4 21', key: '17xu3x' }],
    ['path', { d: 'M17.64 18.67 20 21', key: 'kv2oe2' }],
    ['path', { d: 'm9 13 2 2 4-4', key: '6343dt' }],
  ],
  'alarm-clock-minus': [
    ['circle', { cx: '12', cy: '13', r: '8', key: '3y4lt7' }],
    ['path', { d: 'M5 3 2 6', key: '18tl5t' }],
    ['path', { d: 'm22 6-3-3', key: '1opdir' }],
    ['path', { d: 'M6.38 18.7 4 21', key: '17xu3x' }],
    ['path', { d: 'M17.64 18.67 20 21', key: 'kv2oe2' }],
    ['path', { d: 'M9 13h6', key: '1uhe8q' }],
  ],
  'alarm-clock-off': [
    ['path', { d: 'M6.87 6.87a8 8 0 1 0 11.26 11.26', key: '3on8tj' }],
    ['path', { d: 'M19.9 14.25a8 8 0 0 0-9.15-9.15', key: '15ghsc' }],
    ['path', { d: 'm22 6-3-3', key: '1opdir' }],
    ['path', { d: 'M6.26 18.67 4 21', key: 'yzmioq' }],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
    ['path', { d: 'M4 4 2 6', key: '1ycko6' }],
  ],
  'alarm-clock-plus': [
    ['circle', { cx: '12', cy: '13', r: '8', key: '3y4lt7' }],
    ['path', { d: 'M5 3 2 6', key: '18tl5t' }],
    ['path', { d: 'm22 6-3-3', key: '1opdir' }],
    ['path', { d: 'M6.38 18.7 4 21', key: '17xu3x' }],
    ['path', { d: 'M17.64 18.67 20 21', key: 'kv2oe2' }],
    ['path', { d: 'M12 10v6', key: '1bos4e' }],
    ['path', { d: 'M9 13h6', key: '1uhe8q' }],
  ],
  'alarm-clock': [
    ['circle', { cx: '12', cy: '13', r: '8', key: '3y4lt7' }],
    ['path', { d: 'M12 9v4l2 2', key: '1c63tq' }],
    ['path', { d: 'M5 3 2 6', key: '18tl5t' }],
    ['path', { d: 'm22 6-3-3', key: '1opdir' }],
    ['path', { d: 'M6.38 18.7 4 21', key: '17xu3x' }],
    ['path', { d: 'M17.64 18.67 20 21', key: 'kv2oe2' }],
  ],
  'alarm-smoke': [
    ['path', { d: 'M11 21c0-2.5 2-2.5 2-5', key: '1sicvv' }],
    ['path', { d: 'M16 21c0-2.5 2-2.5 2-5', key: '1o3eny' }],
    ['path', { d: 'm19 8-.8 3a1.25 1.25 0 0 1-1.2 1H7a1.25 1.25 0 0 1-1.2-1L5 8', key: '1bvca4' }],
    ['path', { d: 'M21 3a1 1 0 0 1 1 1v2a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V4a1 1 0 0 1 1-1z', key: 'x3qr1j' }],
    ['path', { d: 'M6 21c0-2.5 2-2.5 2-5', key: 'i3w1gp' }],
  ],
  'align-center-horizontal': [
    ['path', { d: 'M2 12h20', key: '9i4pu4' }],
    ['path', { d: 'M10 16v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-4', key: '11f1s0' }],
    ['path', { d: 'M10 8V4a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v4', key: 't14dx9' }],
    ['path', { d: 'M20 16v1a2 2 0 0 1-2 2h-2a2 2 0 0 1-2-2v-1', key: '1w07xs' }],
    ['path', { d: 'M14 8V7c0-1.1.9-2 2-2h2a2 2 0 0 1 2 2v1', key: '1apec2' }],
  ],
  'align-center-vertical': [
    ['path', { d: 'M12 2v20', key: 't6zp3m' }],
    ['path', { d: 'M8 10H4a2 2 0 0 1-2-2V6c0-1.1.9-2 2-2h4', key: '14d6g8' }],
    ['path', { d: 'M16 10h4a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-4', key: '1e2lrw' }],
    ['path', { d: 'M8 20H7a2 2 0 0 1-2-2v-2c0-1.1.9-2 2-2h1', key: '1fkdwx' }],
    ['path', { d: 'M16 14h1a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2h-1', key: '1euafb' }],
  ],
  'align-end-horizontal': [
    ['rect', { width: '6', height: '16', x: '4', y: '2', rx: '2', key: 'z5wdxg' }],
    ['rect', { width: '6', height: '9', x: '14', y: '9', rx: '2', key: 'um7a8w' }],
    ['path', { d: 'M22 22H2', key: '19qnx5' }],
  ],
  'align-end-vertical': [
    ['rect', { width: '16', height: '6', x: '2', y: '4', rx: '2', key: '10wcwx' }],
    ['rect', { width: '9', height: '6', x: '9', y: '14', rx: '2', key: '4p5bwg' }],
    ['path', { d: 'M22 22V2', key: '12ipfv' }],
  ],
  'align-horizontal-distribute-center': [
    ['rect', { width: '6', height: '14', x: '4', y: '5', rx: '2', key: '1wwnby' }],
    ['rect', { width: '6', height: '10', x: '14', y: '7', rx: '2', key: '1fe6j6' }],
    ['path', { d: 'M17 22v-5', key: '4b6g73' }],
    ['path', { d: 'M17 7V2', key: 'hnrr36' }],
    ['path', { d: 'M7 22v-3', key: '1r4jpn' }],
    ['path', { d: 'M7 5V2', key: 'liy1u9' }],
  ],
  'align-horizontal-distribute-end': [
    ['rect', { width: '6', height: '14', x: '4', y: '5', rx: '2', key: '1wwnby' }],
    ['rect', { width: '6', height: '10', x: '14', y: '7', rx: '2', key: '1fe6j6' }],
    ['path', { d: 'M10 2v20', key: 'uyc634' }],
    ['path', { d: 'M20 2v20', key: '1tx262' }],
  ],
  'align-horizontal-distribute-start': [
    ['rect', { width: '6', height: '14', x: '4', y: '5', rx: '2', key: '1wwnby' }],
    ['rect', { width: '6', height: '10', x: '14', y: '7', rx: '2', key: '1fe6j6' }],
    ['path', { d: 'M4 2v20', key: 'gtpd5x' }],
    ['path', { d: 'M14 2v20', key: 'tg6bpw' }],
  ],
  'align-horizontal-justify-center': [
    ['rect', { width: '6', height: '14', x: '2', y: '5', rx: '2', key: 'dy24zr' }],
    ['rect', { width: '6', height: '10', x: '16', y: '7', rx: '2', key: '13zkjt' }],
    ['path', { d: 'M12 2v20', key: 't6zp3m' }],
  ],
  'align-horizontal-justify-end': [
    ['rect', { width: '6', height: '14', x: '2', y: '5', rx: '2', key: 'dy24zr' }],
    ['rect', { width: '6', height: '10', x: '12', y: '7', rx: '2', key: '1ht384' }],
    ['path', { d: 'M22 2v20', key: '40qfg1' }],
  ],
  'align-horizontal-justify-start': [
    ['rect', { width: '6', height: '14', x: '6', y: '5', rx: '2', key: 'hsirpf' }],
    ['rect', { width: '6', height: '10', x: '16', y: '7', rx: '2', key: '13zkjt' }],
    ['path', { d: 'M2 2v20', key: '1ivd8o' }],
  ],
  'align-horizontal-space-around': [
    ['rect', { width: '6', height: '10', x: '9', y: '7', rx: '2', key: 'yn7j0q' }],
    ['path', { d: 'M4 22V2', key: 'tsjzd3' }],
    ['path', { d: 'M20 22V2', key: '1bnhr8' }],
  ],
  'align-horizontal-space-between': [
    ['rect', { width: '6', height: '14', x: '3', y: '5', rx: '2', key: 'j77dae' }],
    ['rect', { width: '6', height: '10', x: '15', y: '7', rx: '2', key: 'bq30hj' }],
    ['path', { d: 'M3 2v20', key: '1d2pfg' }],
    ['path', { d: 'M21 2v20', key: 'p059bm' }],
  ],
  'align-start-horizontal': [
    ['rect', { width: '6', height: '16', x: '4', y: '6', rx: '2', key: '1n4dg1' }],
    ['rect', { width: '6', height: '9', x: '14', y: '6', rx: '2', key: '17khns' }],
    ['path', { d: 'M22 2H2', key: 'fhrpnj' }],
  ],
  'align-start-vertical': [
    ['rect', { width: '9', height: '6', x: '6', y: '14', rx: '2', key: 'lpm2y7' }],
    ['rect', { width: '16', height: '6', x: '6', y: '4', rx: '2', key: 'rdj6ps' }],
    ['path', { d: 'M2 2v20', key: '1ivd8o' }],
  ],
  'align-vertical-distribute-center': [
    ['path', { d: 'M22 17h-3', key: '1lwga1' }],
    ['path', { d: 'M22 7h-5', key: 'o2endc' }],
    ['path', { d: 'M5 17H2', key: '1gx9xc' }],
    ['path', { d: 'M7 7H2', key: '6bq26l' }],
    ['rect', { x: '5', y: '14', width: '14', height: '6', rx: '2', key: '1qrzuf' }],
    ['rect', { x: '7', y: '4', width: '10', height: '6', rx: '2', key: 'we8e9z' }],
  ],
  'align-vertical-distribute-end': [
    ['rect', { width: '14', height: '6', x: '5', y: '14', rx: '2', key: 'jmoj9s' }],
    ['rect', { width: '10', height: '6', x: '7', y: '4', rx: '2', key: 'aza5on' }],
    ['path', { d: 'M2 20h20', key: 'owomy5' }],
    ['path', { d: 'M2 10h20', key: '1ir3d8' }],
  ],
  'align-vertical-distribute-start': [
    ['rect', { width: '14', height: '6', x: '5', y: '14', rx: '2', key: 'jmoj9s' }],
    ['rect', { width: '10', height: '6', x: '7', y: '4', rx: '2', key: 'aza5on' }],
    ['path', { d: 'M2 14h20', key: 'myj16y' }],
    ['path', { d: 'M2 4h20', key: 'mda7wb' }],
  ],
  'align-vertical-justify-center': [
    ['rect', { width: '14', height: '6', x: '5', y: '16', rx: '2', key: '1i8z2d' }],
    ['rect', { width: '10', height: '6', x: '7', y: '2', rx: '2', key: 'ypihtt' }],
    ['path', { d: 'M2 12h20', key: '9i4pu4' }],
  ],
  'align-vertical-justify-end': [
    ['rect', { width: '14', height: '6', x: '5', y: '12', rx: '2', key: '4l4tp2' }],
    ['rect', { width: '10', height: '6', x: '7', y: '2', rx: '2', key: 'ypihtt' }],
    ['path', { d: 'M2 22h20', key: '272qi7' }],
  ],
  'align-vertical-justify-start': [
    ['rect', { width: '14', height: '6', x: '5', y: '16', rx: '2', key: '1i8z2d' }],
    ['rect', { width: '10', height: '6', x: '7', y: '6', rx: '2', key: '13squh' }],
    ['path', { d: 'M2 2h20', key: '1ennik' }],
  ],
  'align-vertical-space-around': [
    ['rect', { width: '10', height: '6', x: '7', y: '9', rx: '2', key: 'b1zbii' }],
    ['path', { d: 'M22 20H2', key: '1p1f7z' }],
    ['path', { d: 'M22 4H2', key: '1b7qnq' }],
  ],
  'align-vertical-space-between': [
    ['rect', { width: '14', height: '6', x: '5', y: '15', rx: '2', key: '1w91an' }],
    ['rect', { width: '10', height: '6', x: '7', y: '3', rx: '2', key: '17wqzy' }],
    ['path', { d: 'M2 21h20', key: '1nyx9w' }],
    ['path', { d: 'M2 3h20', key: '91anmk' }],
  ],
  ambulance: [
    ['path', { d: 'M10 10H6', key: '1bsnug' }],
    ['path', { d: 'M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2', key: 'wrbu53' }],
    [
      'path',
      {
        d: 'M19 18h2a1 1 0 0 0 1-1v-3.28a1 1 0 0 0-.684-.948l-1.923-.641a1 1 0 0 1-.578-.502l-1.539-3.076A1 1 0 0 0 16.382 8H14',
        key: 'lrkjwd',
      },
    ],
    ['path', { d: 'M8 8v4', key: '1fwk8c' }],
    ['path', { d: 'M9 18h6', key: 'x1upvd' }],
    ['circle', { cx: '17', cy: '18', r: '2', key: '332jqn' }],
    ['circle', { cx: '7', cy: '18', r: '2', key: '19iecd' }],
  ],
  ampersand: [
    ['path', { d: 'M16 12h3', key: '4uvgyw' }],
    [
      'path',
      { d: 'M17.5 12a8 8 0 0 1-8 8A4.5 4.5 0 0 1 5 15.5c0-6 8-4 8-8.5a3 3 0 1 0-6 0c0 3 2.5 8.5 12 13', key: 'nfoe1t' },
    ],
  ],
  ampersands: [
    ['path', { d: 'M10 17c-5-3-7-7-7-9a2 2 0 0 1 4 0c0 2.5-5 2.5-5 6 0 1.7 1.3 3 3 3 2.8 0 5-2.2 5-5', key: '12lh1k' }],
    ['path', { d: 'M22 17c-5-3-7-7-7-9a2 2 0 0 1 4 0c0 2.5-5 2.5-5 6 0 1.7 1.3 3 3 3 2.8 0 5-2.2 5-5', key: '173c68' }],
  ],
  amphora: [
    ['path', { d: 'M10 2v5.632c0 .424-.272.795-.653.982A6 6 0 0 0 6 14c.006 4 3 7 5 8', key: '1h8rid' }],
    ['path', { d: 'M10 5H8a2 2 0 0 0 0 4h.68', key: '3ezsi6' }],
    ['path', { d: 'M14 2v5.632c0 .424.272.795.652.982A6 6 0 0 1 18 14c0 4-3 7-5 8', key: 'yt6q09' }],
    ['path', { d: 'M14 5h2a2 2 0 0 1 0 4h-.68', key: '8f95yk' }],
    ['path', { d: 'M18 22H6', key: 'mg6kv4' }],
    ['path', { d: 'M9 2h6', key: '1jrp98' }],
  ],
  anchor: [
    ['path', { d: 'M12 6v16', key: 'nqf5sj' }],
    ['path', { d: 'm19 13 2-1a9 9 0 0 1-18 0l2 1', key: 'y7qv08' }],
    ['path', { d: 'M9 11h6', key: '1fldmi' }],
    ['circle', { cx: '12', cy: '4', r: '2', key: 'muu5ef' }],
  ],
  angle: [
    ['path', { d: 'M3 3v16a2 2 0 0 0 2 2h16', key: 'c24i48' }],
    ['path', { d: 'M3 11a10 10 0 0 1 10 10', key: 'jhvw44' }],
  ],
  antenna: [
    ['path', { d: 'M2 12 7 2', key: '117k30' }],
    ['path', { d: 'm7 12 5-10', key: '1tvx22' }],
    ['path', { d: 'm12 12 5-10', key: 'ev1o1a' }],
    ['path', { d: 'm17 12 5-10', key: '1e4ti3' }],
    ['path', { d: 'M4.5 7h15', key: 'vlsxkz' }],
    ['path', { d: 'M12 16v6', key: 'c8a4gj' }],
  ],
  anvil: [
    ['path', { d: 'M7 10H6a4 4 0 0 1-4-4 1 1 0 0 1 1-1h4', key: '1hjpb6' }],
    ['path', { d: 'M7 5a1 1 0 0 1 1-1h13a1 1 0 0 1 1 1 7 7 0 0 1-7 7H8a1 1 0 0 1-1-1z', key: '1qn45f' }],
    ['path', { d: 'M9 12v5', key: '3anwtq' }],
    ['path', { d: 'M15 12v5', key: '5xh3zn' }],
    ['path', { d: 'M5 20a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3 1 1 0 0 1-1 1H6a1 1 0 0 1-1-1', key: '1fi4x8' }],
  ],
  aperture: [
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
    ['path', { d: 'm14.31 8 5.74 9.94', key: '1y6ab4' }],
    ['path', { d: 'M9.69 8h11.48', key: '1wxppr' }],
    ['path', { d: 'm7.38 12 5.74-9.94', key: '1grp0k' }],
    ['path', { d: 'M9.69 16 3.95 6.06', key: 'libnyf' }],
    ['path', { d: 'M14.31 16H2.83', key: 'x5fava' }],
    ['path', { d: 'm16.62 12-5.74 9.94', key: '1vwawt' }],
  ],
  'app-window-mac-minus': [
    ['path', { d: 'M10 8h.01', key: '1r9ogq' }],
    ['path', { d: 'M13.354 20H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v7', key: '1yqb14' }],
    ['path', { d: 'M16 17h6', key: '1ook5g' }],
    ['path', { d: 'M6 8h.01', key: 'x9i8wu' }],
  ],
  'app-window-mac-plus': [
    ['path', { d: 'M10 8h.01', key: '1r9ogq' }],
    ['path', { d: 'M16 17h6', key: '1ook5g' }],
    ['path', { d: 'M19 14v6', key: '1ckrd5' }],
    ['path', { d: 'M22 11V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h9', key: '18lo6f' }],
    ['path', { d: 'M6 8h.01', key: 'x9i8wu' }],
  ],
  'app-window-mac-x': [
    ['path', { d: 'M10 8h.01', key: '1r9ogq' }],
    ['path', { d: 'M12.5 20H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v4.5', key: 'ydx7x6' }],
    ['path', { d: 'm16.5 14.5 5 5', key: 'ozpm51' }],
    ['path', { d: 'm21.5 14.5-5 5', key: '1bnlip' }],
    ['path', { d: 'M6 8h.01', key: 'x9i8wu' }],
  ],
  'app-window-mac': [
    ['rect', { width: '20', height: '16', x: '2', y: '4', rx: '2', key: '18n3k1' }],
    ['path', { d: 'M6 8h.01', key: 'x9i8wu' }],
    ['path', { d: 'M10 8h.01', key: '1r9ogq' }],
    ['path', { d: 'M14 8h.01', key: '1primd' }],
  ],
  'app-window-minus': [
    ['path', { d: 'M13.354 20H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v7', key: '1yqb14' }],
    ['path', { d: 'M14 4v4', key: 'o72zus' }],
    ['path', { d: 'M16 17h6', key: '1ook5g' }],
    ['path', { d: 'M18 4v4', key: '3b56o8' }],
    ['path', { d: 'M22 8H2', key: 'ysyahh' }],
  ],
  'app-window-plus': [
    ['path', { d: 'M14 4v4', key: 'o72zus' }],
    ['path', { d: 'M16 17h6', key: '1ook5g' }],
    ['path', { d: 'M18 4v4', key: '3b56o8' }],
    ['path', { d: 'M19 14v6', key: '1ckrd5' }],
    ['path', { d: 'M2 8h20', key: 'd11cs7' }],
    ['path', { d: 'M22 11V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h9', key: '18lo6f' }],
  ],
  'app-window-x': [
    ['path', { d: 'M12.5 20H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v4.5', key: 'ydx7x6' }],
    ['path', { d: 'M14 4v4', key: 'o72zus' }],
    ['path', { d: 'm16.5 14.5 5 5', key: 'ozpm51' }],
    ['path', { d: 'M18 4v4', key: '3b56o8' }],
    ['path', { d: 'M2 8h20', key: 'd11cs7' }],
    ['path', { d: 'm21.5 14.5-5 5', key: '1bnlip' }],
  ],
  'app-window': [
    ['rect', { x: '2', y: '4', width: '20', height: '16', rx: '2', key: 'izxlao' }],
    ['path', { d: 'M14 4v4', key: 'o72zus' }],
    ['path', { d: 'M18 4v4', key: '3b56o8' }],
    ['path', { d: 'M2 8h20', key: 'd11cs7' }],
  ],
  apple: [
    ['path', { d: 'M12 6.528V3a1 1 0 0 1 1-1', key: 'w7h48b' }],
    [
      'path',
      {
        d: 'M18.237 21A15 15 0 0 0 22 11a6 6 0 0 0-10-4.472A6 6 0 0 0 2 11a15.1 15.1 0 0 0 3.763 10 3 3 0 0 0 3.648.648 5.5 5.5 0 0 1 5.178 0A3 3 0 0 0 18.237 21',
        key: '110c12',
      },
    ],
  ],
  'archive-arrow-down': [
    ['path', { d: 'M12 13v8', key: '1l5pq0' }],
    ['path', { d: 'M20 8v11a2 2 0 0 1-2 2h-.343', key: 'yw7gyh' }],
    ['path', { d: 'M4 8v11a2 2 0 0 0 2 2h.343', key: 'huy5ri' }],
    ['path', { d: 'm9 18 3 3 3-3', key: '1ne217' }],
    ['rect', { x: '2', y: '3', width: '20', height: '5', rx: '1', key: 'nmr8ti' }],
  ],
  'archive-arrow-up': [
    ['path', { d: 'M12 13v8', key: '1l5pq0' }],
    ['path', { d: 'M20 8v11a2 2 0 0 1-2 2h-2', key: '1gkqxj' }],
    ['path', { d: 'M4 8v11a2 2 0 0 0 2 2h2', key: 'tvwodi' }],
    ['path', { d: 'm9 16 3-3 3 3', key: '1idcnm' }],
    ['rect', { x: '2', y: '3', width: '20', height: '5', rx: '1', key: 'nmr8ti' }],
  ],
  'archive-x': [
    ['rect', { width: '20', height: '5', x: '2', y: '3', rx: '1', key: '1wp1u1' }],
    ['path', { d: 'M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8', key: '1s80jp' }],
    ['path', { d: 'm9.5 17 5-5', key: 'nakeu6' }],
    ['path', { d: 'm9.5 12 5 5', key: '1hccrj' }],
  ],
  archive: [
    ['rect', { width: '20', height: '5', x: '2', y: '3', rx: '1', key: '1wp1u1' }],
    ['path', { d: 'M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8', key: '1s80jp' }],
    ['path', { d: 'M10 12h4', key: 'a56b0p' }],
  ],
  armchair: [
    ['path', { d: 'M19 9V6a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2v3', key: 'irtipd' }],
    [
      'path',
      {
        d: 'M3 16a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5a2 2 0 0 0-4 0v1.5a.5.5 0 0 1-.5.5h-9a.5.5 0 0 1-.5-.5V11a2 2 0 0 0-4 0z',
        key: '1qyhux',
      },
    ],
    ['path', { d: 'M5 18v2', key: 'ppbyun' }],
    ['path', { d: 'M19 18v2', key: 'gy7782' }],
  ],
  'armenian-dram': [
    ['path', { d: 'M11 10h8', key: 'cn0dty' }],
    ['path', { d: 'M11 14h8', key: 'lksjnm' }],
    ['path', { d: 'M17 20V10a6 6 0 0 0-12 0', key: '1gdsmd' }],
  ],
  'arrow-big-down-dash': [
    [
      'path',
      {
        d: 'M14 8a1 1 0 0 1 1 1v2a1 1 0 0 0 1 1h3.293a.707.707 0 0 1 .5 1.207l-6.939 6.939a1.207 1.207 0 0 1-1.708 0l-6.94-6.94a.707.707 0 0 1 .5-1.206H8a1 1 0 0 0 1-1V9a1 1 0 0 1 1-1z',
        key: '1b91ra',
      },
    ],
    ['path', { d: 'M9 4h6', key: '10am2s' }],
  ],
  'arrow-big-down': [
    [
      'path',
      {
        d: 'M9 5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v6a1 1 0 0 0 1 1h3.293a.707.707 0 0 1 .5 1.207l-7.086 7.086a1 1 0 0 1-1.414 0l-7.086-7.086a.707.707 0 0 1 .5-1.207H8a1 1 0 0 0 1-1z',
        key: '1o3tkq',
      },
    ],
  ],
  'arrow-big-left-dash': [
    [
      'path',
      {
        d: 'M13 9a1 1 0 0 1-1-1V4.707a.707.707 0 0 0-1.207-.5l-6.94 6.94a1.207 1.207 0 0 0 0 1.707l6.94 6.94a.707.707 0 0 0 1.207-.5V16a1 1 0 0 1 1-1h2a1 1 0 0 0 1-1v-4a1 1 0 0 0-1-1z',
        key: '17jy80',
      },
    ],
    ['path', { d: 'M20 9v6', key: '14roy0' }],
  ],
  'arrow-big-left': [
    [
      'path',
      {
        d: 'M10.793 19.793a.707.707 0 0 0 1.207-.5V16a1 1 0 0 1 1-1h6a1 1 0 0 0 1-1v-4a1 1 0 0 0-1-1h-6a1 1 0 0 1-1-1V4.707a.707.707 0 0 0-1.207-.5l-6.94 6.94a1.207 1.207 0 0 0 0 1.707z',
        key: 'qbhtmx',
      },
    ],
  ],
  'arrow-big-right-dash': [
    [
      'path',
      {
        d: 'M11 9a1 1 0 0 0 1-1V4.707a.707.707 0 0 1 1.207-.5l6.94 6.94a1.207 1.207 0 0 1 0 1.707l-6.94 6.94a.707.707 0 0 1-1.207-.5V16a1 1 0 0 0-1-1H9a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1z',
        key: '9idyso',
      },
    ],
    ['path', { d: 'M4 9v6', key: 'bns7oa' }],
  ],
  'arrow-big-right': [
    [
      'path',
      {
        d: 'M13.207 19.793a.707.707 0 0 1-1.207-.5V16a1 1 0 0 0-1-1H5a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1h6a1 1 0 0 0 1-1V4.707a.707.707 0 0 1 1.207-.5l6.94 6.94a1.207 1.207 0 0 1 0 1.707z',
        key: 'zee3eo',
      },
    ],
  ],
  'arrow-big-up-dash': [
    [
      'path',
      {
        d: 'M14 16a1 1 0 0 0 1-1v-2a1 1 0 0 1 1-1h3.293a.707.707 0 0 0 .5-1.207l-6.939-6.939a1.207 1.207 0 0 0-1.708 0l-6.94 6.94a.707.707 0 0 0 .5 1.206H8a1 1 0 0 1 1 1v2a1 1 0 0 0 1 1z',
        key: 'q57loy',
      },
    ],
    ['path', { d: 'M9 20h6', key: 's66wpe' }],
  ],
  'arrow-big-up': [
    [
      'path',
      {
        d: 'M9 19a1 1 0 0 0 1 1h4a1 1 0 0 0 1-1v-6a1 1 0 0 1 1-1h3.293a.707.707 0 0 0 .5-1.207l-7.086-7.086a1 1 0 0 0-1.414 0l-7.086 7.086a.707.707 0 0 0 .5 1.207H8a1 1 0 0 1 1 1z',
        key: '106j91',
      },
    ],
  ],
  'arrow-down-0-1': [
    ['path', { d: 'm3 16 4 4 4-4', key: '1co6wj' }],
    ['path', { d: 'M7 20V4', key: '1yoxec' }],
    ['rect', { x: '15', y: '4', width: '4', height: '6', ry: '2', key: '1bwicg' }],
    ['path', { d: 'M17 20v-6h-2', key: '1qp1so' }],
    ['path', { d: 'M15 20h4', key: '1j968p' }],
  ],
  'arrow-down-1-0': [
    ['path', { d: 'm3 16 4 4 4-4', key: '1co6wj' }],
    ['path', { d: 'M7 20V4', key: '1yoxec' }],
    ['path', { d: 'M17 10V4h-2', key: 'zcsr5x' }],
    ['path', { d: 'M15 10h4', key: 'id2lce' }],
    ['rect', { x: '15', y: '14', width: '4', height: '6', ry: '2', key: '33xykx' }],
  ],
  'arrow-down-a-z': [
    ['path', { d: 'm3 16 4 4 4-4', key: '1co6wj' }],
    ['path', { d: 'M7 20V4', key: '1yoxec' }],
    ['path', { d: 'M20 8h-5', key: '1vsyxs' }],
    ['path', { d: 'M15 10V6.5a2.5 2.5 0 0 1 5 0V10', key: 'ag13bf' }],
    ['path', { d: 'M15 14h5l-5 6h5', key: 'ur5jdg' }],
  ],
  'arrow-down-from-line': [
    ['path', { d: 'M19 3H5', key: '1236rx' }],
    ['path', { d: 'M12 21V7', key: 'gj6g52' }],
    ['path', { d: 'm6 15 6 6 6-6', key: 'h15q88' }],
  ],
  'arrow-down-left': [
    ['path', { d: 'M17 7 7 17', key: '15tmo1' }],
    ['path', { d: 'M17 17H7V7', key: '1org7z' }],
  ],
  'arrow-down-narrow-wide': [
    ['path', { d: 'm3 16 4 4 4-4', key: '1co6wj' }],
    ['path', { d: 'M7 20V4', key: '1yoxec' }],
    ['path', { d: 'M11 4h4', key: '6d7r33' }],
    ['path', { d: 'M11 8h7', key: 'djye34' }],
    ['path', { d: 'M11 12h10', key: '1438ji' }],
  ],
  'arrow-down-right': [
    ['path', { d: 'm7 7 10 10', key: '1fmybs' }],
    ['path', { d: 'M17 7v10H7', key: '6fjiku' }],
  ],
  'arrow-down-to-dot': [
    ['path', { d: 'M12 2v14', key: 'jyx4ut' }],
    ['path', { d: 'm19 9-7 7-7-7', key: '1oe3oy' }],
    ['circle', { cx: '12', cy: '21', r: '1', key: 'o0uj5v' }],
  ],
  'arrow-down-to-line': [
    ['path', { d: 'M12 17V3', key: '1cwfxf' }],
    ['path', { d: 'm6 11 6 6 6-6', key: '12ii2o' }],
    ['path', { d: 'M19 21H5', key: '150jfl' }],
  ],
  'arrow-down-up': [
    ['path', { d: 'm3 16 4 4 4-4', key: '1co6wj' }],
    ['path', { d: 'M7 20V4', key: '1yoxec' }],
    ['path', { d: 'm21 8-4-4-4 4', key: '1c9v7m' }],
    ['path', { d: 'M17 4v16', key: '7dpous' }],
  ],
  'arrow-down-wide-narrow': [
    ['path', { d: 'm3 16 4 4 4-4', key: '1co6wj' }],
    ['path', { d: 'M7 20V4', key: '1yoxec' }],
    ['path', { d: 'M11 4h10', key: '1w87gc' }],
    ['path', { d: 'M11 8h7', key: 'djye34' }],
    ['path', { d: 'M11 12h4', key: 'q8tih4' }],
  ],
  'arrow-down-z-a': [
    ['path', { d: 'm3 16 4 4 4-4', key: '1co6wj' }],
    ['path', { d: 'M7 4v16', key: '1glfcx' }],
    ['path', { d: 'M15 4h5l-5 6h5', key: '8asdl1' }],
    ['path', { d: 'M15 20v-3.5a2.5 2.5 0 0 1 5 0V20', key: 'r6l5cz' }],
    ['path', { d: 'M20 18h-5', key: '18j1r2' }],
  ],
  'arrow-down': [
    ['path', { d: 'M12 5v14', key: 's699le' }],
    ['path', { d: 'm19 12-7 7-7-7', key: '1idqje' }],
  ],
  'arrow-left-from-line': [
    ['path', { d: 'm9 6-6 6 6 6', key: '7v63n9' }],
    ['path', { d: 'M3 12h14', key: '13k4hi' }],
    ['path', { d: 'M21 19V5', key: 'b4bplr' }],
  ],
  'arrow-left-right': [
    ['path', { d: 'M8 3 4 7l4 4', key: '9rb6wj' }],
    ['path', { d: 'M4 7h16', key: '6tx8e3' }],
    ['path', { d: 'm16 21 4-4-4-4', key: 'siv7j2' }],
    ['path', { d: 'M20 17H4', key: 'h6l3hr' }],
  ],
  'arrow-left-to-line': [
    ['path', { d: 'M3 19V5', key: 'rwsyhb' }],
    ['path', { d: 'm13 6-6 6 6 6', key: '1yhaz7' }],
    ['path', { d: 'M7 12h14', key: 'uoisry' }],
  ],
  'arrow-left': [
    ['path', { d: 'm12 19-7-7 7-7', key: '1l729n' }],
    ['path', { d: 'M19 12H5', key: 'x3x0zl' }],
  ],
  'arrow-right-from-line': [
    ['path', { d: 'M3 5v14', key: '1nt18q' }],
    ['path', { d: 'M21 12H7', key: '13ipq5' }],
    ['path', { d: 'm15 18 6-6-6-6', key: '6tx3qv' }],
  ],
  'arrow-right-left': [
    ['path', { d: 'm16 3 4 4-4 4', key: '1x1c3m' }],
    ['path', { d: 'M20 7H4', key: 'zbl0bi' }],
    ['path', { d: 'm8 21-4-4 4-4', key: 'h9nckh' }],
    ['path', { d: 'M4 17h16', key: 'g4d7ey' }],
  ],
  'arrow-right-to-line': [
    ['path', { d: 'M17 12H3', key: '8awo09' }],
    ['path', { d: 'm11 18 6-6-6-6', key: '8c2y43' }],
    ['path', { d: 'M21 5v14', key: 'nzette' }],
  ],
  'arrow-right': [
    ['path', { d: 'M5 12h14', key: '1ays0h' }],
    ['path', { d: 'm12 5 7 7-7 7', key: 'xquz4c' }],
  ],
  'arrow-up-0-1': [
    ['path', { d: 'm3 8 4-4 4 4', key: '11wl7u' }],
    ['path', { d: 'M7 4v16', key: '1glfcx' }],
    ['rect', { x: '15', y: '4', width: '4', height: '6', ry: '2', key: '1bwicg' }],
    ['path', { d: 'M17 20v-6h-2', key: '1qp1so' }],
    ['path', { d: 'M15 20h4', key: '1j968p' }],
  ],
  'arrow-up-1-0': [
    ['path', { d: 'm3 8 4-4 4 4', key: '11wl7u' }],
    ['path', { d: 'M7 4v16', key: '1glfcx' }],
    ['path', { d: 'M17 10V4h-2', key: 'zcsr5x' }],
    ['path', { d: 'M15 10h4', key: 'id2lce' }],
    ['rect', { x: '15', y: '14', width: '4', height: '6', ry: '2', key: '33xykx' }],
  ],
  'arrow-up-a-z': [
    ['path', { d: 'm3 8 4-4 4 4', key: '11wl7u' }],
    ['path', { d: 'M7 4v16', key: '1glfcx' }],
    ['path', { d: 'M20 8h-5', key: '1vsyxs' }],
    ['path', { d: 'M15 10V6.5a2.5 2.5 0 0 1 5 0V10', key: 'ag13bf' }],
    ['path', { d: 'M15 14h5l-5 6h5', key: 'ur5jdg' }],
  ],
  'arrow-up-down': [
    ['path', { d: 'm21 16-4 4-4-4', key: 'f6ql7i' }],
    ['path', { d: 'M17 20V4', key: '1ejh1v' }],
    ['path', { d: 'm3 8 4-4 4 4', key: '11wl7u' }],
    ['path', { d: 'M7 4v16', key: '1glfcx' }],
  ],
  'arrow-up-from-dot': [
    ['path', { d: 'm5 9 7-7 7 7', key: '1hw5ic' }],
    ['path', { d: 'M12 16V2', key: 'ywoabb' }],
    ['circle', { cx: '12', cy: '21', r: '1', key: 'o0uj5v' }],
  ],
  'arrow-up-from-line': [
    ['path', { d: 'm18 9-6-6-6 6', key: 'kcunyi' }],
    ['path', { d: 'M12 3v14', key: '7cf3v8' }],
    ['path', { d: 'M5 21h14', key: '11awu3' }],
  ],
  'arrow-up-left': [
    ['path', { d: 'M7 17V7h10', key: '11bw93' }],
    ['path', { d: 'M17 17 7 7', key: '2786uv' }],
  ],
  'arrow-up-narrow-wide': [
    ['path', { d: 'm3 8 4-4 4 4', key: '11wl7u' }],
    ['path', { d: 'M7 4v16', key: '1glfcx' }],
    ['path', { d: 'M11 12h4', key: 'q8tih4' }],
    ['path', { d: 'M11 16h7', key: 'uosisv' }],
    ['path', { d: 'M11 20h10', key: 'jvxblo' }],
  ],
  'arrow-up-right': [
    ['path', { d: 'M7 7h10v10', key: '1tivn9' }],
    ['path', { d: 'M7 17 17 7', key: '1vkiza' }],
  ],
  'arrow-up-to-line': [
    ['path', { d: 'M5 3h14', key: '7usisc' }],
    ['path', { d: 'm18 13-6-6-6 6', key: '1kf1n9' }],
    ['path', { d: 'M12 7v14', key: '1akyts' }],
  ],
  'arrow-up-wide-narrow': [
    ['path', { d: 'm3 8 4-4 4 4', key: '11wl7u' }],
    ['path', { d: 'M7 4v16', key: '1glfcx' }],
    ['path', { d: 'M11 12h10', key: '1438ji' }],
    ['path', { d: 'M11 16h7', key: 'uosisv' }],
    ['path', { d: 'M11 20h4', key: '1krc32' }],
  ],
  'arrow-up-z-a': [
    ['path', { d: 'm3 8 4-4 4 4', key: '11wl7u' }],
    ['path', { d: 'M7 4v16', key: '1glfcx' }],
    ['path', { d: 'M15 4h5l-5 6h5', key: '8asdl1' }],
    ['path', { d: 'M15 20v-3.5a2.5 2.5 0 0 1 5 0V20', key: 'r6l5cz' }],
    ['path', { d: 'M20 18h-5', key: '18j1r2' }],
  ],
  'arrow-up': [
    ['path', { d: 'm5 12 7-7 7 7', key: 'hav0vg' }],
    ['path', { d: 'M12 19V5', key: 'x0mq9r' }],
  ],
  'arrows-from-axis-dashed-horizontal': [
    ['path', { d: 'M10 12H8', key: 's88cx1' }],
    ['path', { d: 'M12 16v6', key: 'c8a4gj' }],
    ['path', { d: 'M12 2v6', key: 'fhb6o6' }],
    ['path', { d: 'M16 12h-2', key: '10asgb' }],
    ['path', { d: 'M22 12h-2', key: '14jgyd' }],
    ['path', { d: 'M4 12H2', key: 'rhcxmi' }],
    ['path', { d: 'm9 19 3 3 3-3', key: '1fhphp' }],
    ['path', { d: 'm9 5 3-3 3 3', key: 'l8vdw6' }],
  ],
  'arrows-from-axis-dashed-vertical': [
    ['path', { d: 'M12 10V8', key: '3a8dob' }],
    ['path', { d: 'M12 16v-2', key: 'ougq7u' }],
    ['path', { d: 'M12 22v-2', key: '1osdcq' }],
    ['path', { d: 'M12 4V2', key: '1k5q1u' }],
    ['path', { d: 'm19 15 3-3-3-3', key: 'wjy7rq' }],
    ['path', { d: 'M22 12h-6', key: '1eg9hc' }],
    ['path', { d: 'm5 15-3-3 3-3', key: '8ew5d7' }],
    ['path', { d: 'M8 12H2', key: '1jqql6' }],
  ],
  'arrows-from-axis-horizontal': [
    ['path', { d: 'M12 16v6', key: 'c8a4gj' }],
    ['path', { d: 'M12 2v6', key: 'fhb6o6' }],
    ['path', { d: 'm15 19-3 3-3-3', key: '11eu04' }],
    ['path', { d: 'm15 5-3-3-3 3', key: 'itvq4r' }],
    ['path', { d: 'M22 12H2', key: 'v4uh5a' }],
  ],
  'arrows-from-axis-vertical': [
    ['path', { d: 'M12 22V2', key: 'zs6s6o' }],
    ['path', { d: 'm19 15 3-3-3-3', key: 'wjy7rq' }],
    ['path', { d: 'M22 12h-6', key: '1eg9hc' }],
    ['path', { d: 'm5 15-3-3 3-3', key: '8ew5d7' }],
    ['path', { d: 'M8 12H2', key: '1jqql6' }],
  ],
  'arrows-to-axis-dashed-horizontal': [
    ['path', { d: 'M10 12H8', key: 's88cx1' }],
    ['path', { d: 'M12 22v-6', key: '6o8u61' }],
    ['path', { d: 'M12 8V2', key: '1wkif3' }],
    ['path', { d: 'm15 19-3-3-3 3', key: 'e37ymu' }],
    ['path', { d: 'm15 5-3 3-3-3', key: '19d6lf' }],
    ['path', { d: 'M16 12h-2', key: '10asgb' }],
    ['path', { d: 'M22 12h-2', key: '14jgyd' }],
    ['path', { d: 'M4 12H2', key: 'rhcxmi' }],
  ],
  'arrows-to-axis-dashed-vertical': [
    ['path', { d: 'M12 10V8', key: '3a8dob' }],
    ['path', { d: 'M12 16v-2', key: 'ougq7u' }],
    ['path', { d: 'M12 22v-2', key: '1osdcq' }],
    ['path', { d: 'M12 4V2', key: '1k5q1u' }],
    ['path', { d: 'M16 12h6', key: '15xry1' }],
    ['path', { d: 'm19 15-3-3 3-3', key: 'citm1i' }],
    ['path', { d: 'M2 12h6', key: '1wqiqv' }],
    ['path', { d: 'm5 15 3-3-3-3', key: '1kdhjc' }],
  ],
  'arrows-to-axis-horizontal': [
    ['path', { d: 'M12 22v-6', key: '6o8u61' }],
    ['path', { d: 'M12 8V2', key: '1wkif3' }],
    ['path', { d: 'm15 19-3-3-3 3', key: 'e37ymu' }],
    ['path', { d: 'm15 5-3 3-3-3', key: '19d6lf' }],
    ['path', { d: 'M22 12H2', key: 'v4uh5a' }],
  ],
  'arrows-to-axis-vertical': [
    ['path', { d: 'M12 22V2', key: 'zs6s6o' }],
    ['path', { d: 'M16 12h6', key: '15xry1' }],
    ['path', { d: 'm19 15-3-3 3-3', key: 'citm1i' }],
    ['path', { d: 'M2 12h6', key: '1wqiqv' }],
    ['path', { d: 'm5 15 3-3-3-3', key: '1kdhjc' }],
  ],
  'arrows-up-from-line': [
    ['path', { d: 'm4 6 3-3 3 3', key: '9aidw8' }],
    ['path', { d: 'M7 17V3', key: '19qxw1' }],
    ['path', { d: 'm14 6 3-3 3 3', key: '6iy689' }],
    ['path', { d: 'M17 17V3', key: 'o0fmgi' }],
    ['path', { d: 'M4 21h16', key: '1h09gz' }],
  ],
  asterisk: [
    ['path', { d: 'M12 5v14', key: 's699le' }],
    ['path', { d: 'm18.065 8.496-12.125 7', key: '1h26g9' }],
    ['path', { d: 'm5.94 8.504 12.125 7', key: 'k77sdm' }],
  ],
  asterism: [
    ['path', { d: 'M12 2v8', key: '1q4o3n' }],
    ['path', { d: 'm14.5 15 7 4', key: '1670u9' }],
    ['path', { d: 'm14.5 19 7-4', key: 'jaoqwf' }],
    ['path', { d: 'M18 13v8', key: '1a00n0' }],
    ['path', { d: 'm2.5 15 7 4', key: 'vrwgih' }],
    ['path', { d: 'm2.5 19 7-4', key: '3e13qw' }],
    ['path', { d: 'M6 13v8', key: '1f4euz' }],
    ['path', { d: 'm8.5 4 7 4', key: 'm1xjk3' }],
    ['path', { d: 'm8.5 8 7-4', key: 't0m5j6' }],
  ],
  astroid: [
    [
      'path',
      {
        d: 'M12.983 21.186a1 1 0 0 1-1.966 0 10 10 0 0 0-8.203-8.203 1 1 0 0 1 0-1.966 10 10 0 0 0 8.203-8.203 1 1 0 0 1 1.966 0 10 10 0 0 0 8.203 8.203 1 1 0 0 1 0 1.966 10 10 0 0 0-8.203 8.203',
        key: '1tipus',
      },
    ],
  ],
  'at-sign': [
    ['circle', { cx: '12', cy: '12', r: '4', key: '4exip2' }],
    ['path', { d: 'M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8', key: '7n84p3' }],
  ],
  atom: [
    ['circle', { cx: '12', cy: '12', r: '1', key: '41hilf' }],
    [
      'path',
      {
        d: 'M20.2 20.2c2.04-2.03.02-7.36-4.5-11.9-4.54-4.52-9.87-6.54-11.9-4.5-2.04 2.03-.02 7.36 4.5 11.9 4.54 4.52 9.87 6.54 11.9 4.5',
        key: 'csjd9w',
      },
    ],
    [
      'path',
      {
        d: 'M15.7 15.7c4.52-4.54 6.54-9.87 4.5-11.9-2.03-2.04-7.36-.02-11.9 4.5-4.52 4.54-6.54 9.87-4.5 11.9 2.03 2.04 7.36.02 11.9-4.5',
        key: '48s74k',
      },
    ],
  ],
  'audio-lines-off': [
    ['path', { d: 'M10 10v11', key: 'tkf9cx' }],
    ['path', { d: 'M10 3v1.35', key: '1rsffz' }],
    ['path', { d: 'M14 14v1', key: 'hsexio' }],
    ['path', { d: 'M14 8v.35', key: 'isohmc' }],
    ['path', { d: 'M18 5v7.35', key: '1b0cqo' }],
    ['path', { d: 'M2 10v3', key: '1fnikh' }],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
    ['path', { d: 'M22 10v3', key: '154ddg' }],
    ['path', { d: 'M6 6v11', key: '11sgs0' }],
  ],
  'audio-lines-x': [
    ['path', { d: 'M10 3v18', key: 'yhl04a' }],
    ['path', { d: 'M14 8v6.35', key: '1ubbml' }],
    ['path', { d: 'm17 17 5 5', key: 'p7ous7' }],
    ['path', { d: 'M18 5v8.1', key: '1icuhc' }],
    ['path', { d: 'M2 10v3', key: '1fnikh' }],
    ['path', { d: 'M22 10v3', key: '154ddg' }],
    ['path', { d: 'm22 17-5 5', key: 'gqnmv0' }],
    ['path', { d: 'M6 6v11', key: '11sgs0' }],
  ],
  'audio-lines': [
    ['path', { d: 'M2 10v3', key: '1fnikh' }],
    ['path', { d: 'M6 6v11', key: '11sgs0' }],
    ['path', { d: 'M10 3v18', key: 'yhl04a' }],
    ['path', { d: 'M14 8v7', key: '3a1oy3' }],
    ['path', { d: 'M18 5v13', key: '123xd1' }],
    ['path', { d: 'M22 10v3', key: '154ddg' }],
  ],
  'audio-waveform': [
    [
      'path',
      {
        d: 'M2 13a2 2 0 0 0 2-2V7a2 2 0 0 1 4 0v13a2 2 0 0 0 4 0V4a2 2 0 0 1 4 0v13a2 2 0 0 0 4 0v-4a2 2 0 0 1 2-2',
        key: '57tc96',
      },
    ],
  ],
  avocado: [
    [
      'path',
      {
        d: 'M13.465 3.464a5 5 0 0 1 7.07 0 5 5 0 0 1 0 7.072c-1.204 1.203-2.38 2.89-2.614 4.577A8 8 0 1 1 8.886 6.08c1.687-.235 3.375-1.41 4.579-2.615',
        key: '3dyc65',
      },
    ],
    ['circle', { cx: '10', cy: '14', r: '3', key: '1l1kct' }],
  ],
  award: [
    [
      'path',
      {
        d: 'm15.477 12.89 1.515 8.526a.5.5 0 0 1-.81.47l-3.58-2.687a1 1 0 0 0-1.197 0l-3.586 2.686a.5.5 0 0 1-.81-.469l1.514-8.526',
        key: '1yiouv',
      },
    ],
    ['circle', { cx: '12', cy: '8', r: '6', key: '1vp47v' }],
  ],
  axe: [
    ['path', { d: 'm14 12-8.381 8.38a1 1 0 0 1-3.001-3L11 9', key: '5z9253' }],
    [
      'path',
      {
        d: 'M15 15.5a.5.5 0 0 0 .5.5A6.5 6.5 0 0 0 22 9.5a.5.5 0 0 0-.5-.5h-1.672a2 2 0 0 1-1.414-.586l-5.062-5.062a1.205 1.205 0 0 0-1.704 0L9.352 5.648a1.205 1.205 0 0 0 0 1.704l5.062 5.062A2 2 0 0 1 15 13.828z',
        key: '19zklq',
      },
    ],
  ],
  'axis-3d': [
    ['path', { d: 'M13.5 10.5 15 9', key: '1nsxvm' }],
    ['path', { d: 'M4 4v15a1 1 0 0 0 1 1h15', key: '1w6lkd' }],
    ['path', { d: 'M4.293 19.707 6 18', key: '3g1p8c' }],
    ['path', { d: 'm9 15 1.5-1.5', key: '1xfbes' }],
  ],
  'azerbaijani-manat': [
    ['path', { d: 'M12 4v16', key: '1654pz' }],
    ['path', { d: 'M18 20v-8a6 6 0 0 0-12 0v8', key: 'nm1zum' }],
  ],
  baby: [
    ['path', { d: 'M10 16c.5.3 1.2.5 2 .5s1.5-.2 2-.5', key: '1u7htd' }],
    ['path', { d: 'M15 12h.01', key: '1k8ypt' }],
    [
      'path',
      {
        d: 'M19.38 6.813A9 9 0 0 1 20.8 10.2a2 2 0 0 1 0 3.6 9 9 0 0 1-17.6 0 2 2 0 0 1 0-3.6A9 9 0 0 1 12 3c2 0 3.5 1.1 3.5 2.5s-.9 2.5-2 2.5c-.8 0-1.5-.4-1.5-1',
        key: '11xh7x',
      },
    ],
    ['path', { d: 'M9 12h.01', key: '157uk2' }],
  ],
  backpack: [
    ['path', { d: 'M4 10a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z', key: '1ol0lm' }],
    ['path', { d: 'M8 10h8', key: 'c7uz4u' }],
    ['path', { d: 'M8 18h8', key: '1no2b1' }],
    ['path', { d: 'M8 22v-6a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v6', key: '1fr6do' }],
    ['path', { d: 'M9 6V4a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2', key: 'donm21' }],
  ],
  bacon: [
    [
      'path',
      {
        d: 'M2.795 16.804c-.789-.79-1.09-2.018-.442-2.928 1.933-2.713 4.414-1.05 6.145-5.378 1.868-4.67 4.608-2.366 6.592-6.107.218-.412.78-.53 1.11-.2l5.005 5.005c.789.79 1.09 2.018.442 2.928-1.933 2.713-4.414 1.05-6.145 5.378-1.868 4.67-4.608 2.366-6.591 6.107-.22.412-.78.53-1.11.2z',
        key: '15j3n2',
      },
    ],
    ['path', { d: 'M4.5 18.5c2-5 5-2 7-7s5-2 7-7', key: '191iws' }],
  ],
  'badge-cent': [
    [
      'path',
      {
        d: 'M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76',
        key: '18242g',
      },
    ],
    ['path', { d: 'M12 7v10', key: 'jspqdw' }],
    ['path', { d: 'M15.4 10a4 4 0 1 0 0 4', key: '2eqtx8' }],
  ],
  'badge-check': [
    [
      'path',
      {
        d: 'M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76',
        key: '18242g',
      },
    ],
    ['path', { d: 'm16 9-5.5 5.5L8 12', key: 'xofnsj' }],
  ],
  'badge-dollar-sign': [
    [
      'path',
      {
        d: 'M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76',
        key: '18242g',
      },
    ],
    ['path', { d: 'M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8', key: '1h4pet' }],
    ['path', { d: 'M12 18V6', key: 'zqpxq5' }],
  ],
  'badge-euro': [
    [
      'path',
      {
        d: 'M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76',
        key: '18242g',
      },
    ],
    ['path', { d: 'M7 12h5', key: 'gblrwe' }],
    ['path', { d: 'M15 9.4a4 4 0 1 0 0 5.2', key: '1makmb' }],
  ],
  'badge-exclamation-point': [
    [
      'path',
      {
        d: 'M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76',
        key: '18242g',
      },
    ],
    ['line', { x1: '12', x2: '12', y1: '8', y2: '12', key: '1pkeuh' }],
    ['line', { x1: '12', x2: '12.01', y1: '16', y2: '16', key: '4dfq90' }],
  ],
  'badge-indian-rupee': [
    [
      'path',
      {
        d: 'M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76',
        key: '18242g',
      },
    ],
    ['path', { d: 'M8 8h8', key: '1bis0t' }],
    ['path', { d: 'M8 12h8', key: '1wcyev' }],
    ['path', { d: 'm13 17-5-1h1a4 4 0 0 0 0-8', key: 'nu2bwa' }],
  ],
  'badge-info': [
    [
      'path',
      {
        d: 'M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76',
        key: '18242g',
      },
    ],
    ['line', { x1: '12', x2: '12', y1: '16', y2: '12', key: '1y1yb1' }],
    ['line', { x1: '12', x2: '12.01', y1: '8', y2: '8', key: '110wyk' }],
  ],
  'badge-japanese-yen': [
    [
      'path',
      {
        d: 'M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76',
        key: '18242g',
      },
    ],
    ['path', { d: 'm9 8 3 3v7', key: '17yadx' }],
    ['path', { d: 'm12 11 3-3', key: 'p4cfq1' }],
    ['path', { d: 'M9 12h6', key: '1c52cq' }],
    ['path', { d: 'M9 16h6', key: '8wimt3' }],
  ],
  'badge-minus': [
    [
      'path',
      {
        d: 'M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76',
        key: '18242g',
      },
    ],
    ['line', { x1: '8', x2: '16', y1: '12', y2: '12', key: '1jonct' }],
  ],
  'badge-percent': [
    [
      'path',
      {
        d: 'M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76',
        key: '18242g',
      },
    ],
    ['path', { d: 'm15 9-6 6', key: '1uzhvr' }],
    ['path', { d: 'M9 9h.01', key: '1q5me6' }],
    ['path', { d: 'M15 15h.01', key: 'lqbp3k' }],
  ],
  'badge-plus': [
    [
      'path',
      {
        d: 'M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76',
        key: '18242g',
      },
    ],
    ['line', { x1: '12', x2: '12', y1: '8', y2: '16', key: '10p56q' }],
    ['line', { x1: '8', x2: '16', y1: '12', y2: '12', key: '1jonct' }],
  ],
  'badge-pound-sterling': [
    [
      'path',
      {
        d: 'M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76',
        key: '18242g',
      },
    ],
    ['path', { d: 'M8 12h4', key: 'qz6y1c' }],
    ['path', { d: 'M10 16V9.5a2.5 2.5 0 0 1 5 0', key: '3mlbjk' }],
    ['path', { d: 'M8 16h7', key: 'sbedsn' }],
  ],
  'badge-question-mark': [
    [
      'path',
      {
        d: 'M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76',
        key: '18242g',
      },
    ],
    ['path', { d: 'M9 9.5a3 2.5 0 0 1 6 0c0 2-2 2-3 3.5', key: '1k8m61' }],
    ['path', { d: 'M12 17h.01', key: 'p32p05' }],
  ],
  'badge-russian-ruble': [
    [
      'path',
      {
        d: 'M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76',
        key: '18242g',
      },
    ],
    ['path', { d: 'M9 16h5', key: '1syiyw' }],
    ['path', { d: 'M9 12h5a2 2 0 1 0 0-4h-3v9', key: '1ge9c1' }],
  ],
  'badge-swiss-franc': [
    [
      'path',
      {
        d: 'M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76',
        key: '18242g',
      },
    ],
    ['path', { d: 'M11 17V8h4', key: '1bfq6y' }],
    ['path', { d: 'M11 12h3', key: '2eqnfz' }],
    ['path', { d: 'M9 16h4', key: '1skf3a' }],
  ],
  'badge-turkish-lira': [
    ['path', { d: 'M11 7v10a5 5 0 0 0 5-5', key: '1ja3ih' }],
    ['path', { d: 'm15 8-6 3', key: '4x0uwz' }],
    [
      'path',
      {
        d: 'M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76',
        key: '18242g',
      },
    ],
  ],
  'badge-x': [
    [
      'path',
      {
        d: 'M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76',
        key: '18242g',
      },
    ],
    ['line', { x1: '15', x2: '9', y1: '9', y2: '15', key: 'f7djnv' }],
    ['line', { x1: '9', x2: '15', y1: '9', y2: '15', key: '1shsy8' }],
  ],
  badge: [
    [
      'path',
      {
        d: 'M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76',
        key: '18242g',
      },
    ],
  ],
  'baggage-claim': [
    ['path', { d: 'M22 18H6a2 2 0 0 1-2-2V7a2 2 0 0 0-2-2', key: '4irg2o' }],
    ['path', { d: 'M17 14V4a2 2 0 0 0-2-2h-1a2 2 0 0 0-2 2v10', key: '14fcyx' }],
    ['rect', { width: '13', height: '8', x: '8', y: '6', rx: '1', key: 'o6oiis' }],
    ['circle', { cx: '18', cy: '20', r: '2', key: 't9985n' }],
    ['circle', { cx: '9', cy: '20', r: '2', key: 'e5v82j' }],
  ],
  balcony: [
    ['path', { d: 'M12 8v14', key: '1xjo0n' }],
    ['path', { d: 'M16 15v7', key: 'rkrmqd' }],
    ['path', { d: 'M18 15V8A6 6 0 0 0 6 8h12', key: '1q3npa' }],
    ['path', { d: 'M20 15v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-5', key: 'e5xjov' }],
    ['path', { d: 'M3 15h18', key: '5xshup' }],
    ['path', { d: 'M6 8v7', key: '1gi7h2' }],
    ['path', { d: 'M8 15v7', key: '1lt05m' }],
  ],
  'ball-wave': [
    [
      'path',
      { d: 'M2 20c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1', key: '17ivm9' },
    ],
    ['path', { d: 'M7.757 13.243a2 6 45 1 0 8.486-8.486 2 6 45 1 0-8.486 8.486', key: '1i25wk' }],
    ['circle', { cx: '12', cy: '9', r: '6', key: '1nw4tq' }],
  ],
  balloon: [
    ['path', { d: 'M12 16v1a2 2 0 0 0 2 2h1a2 2 0 0 1 2 2v1', key: '2nz4b' }],
    ['path', { d: 'M12 6a2 2 0 0 1 2 2', key: '7y7d82' }],
    ['path', { d: 'M18 8c0 4-3.5 8-6 8s-6-4-6-8a6 6 0 0 1 12 0', key: 'vqb5s3' }],
  ],
  ban: [
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
    ['path', { d: 'M4.929 4.929 19.07 19.071', key: '196cmz' }],
  ],
  banana: [
    ['path', { d: 'M4 13c3.5-2 8-2 10 2a5.5 5.5 0 0 1 8 5', key: '1cscit' }],
    [
      'path',
      {
        d: 'M5.15 17.89c5.52-1.52 8.65-6.89 7-12C11.55 4 11.5 2 13 2c3.22 0 5 5.5 5 8 0 6.5-4.2 12-10.49 12C5.11 22 2 22 2 20c0-1.5 1.14-1.55 3.15-2.11',
        key: 'jedwpe',
      },
    ],
  ],
  bandage: [
    ['path', { d: 'M10 10.01h.01', key: '1e9xi7' }],
    ['path', { d: 'M10 14.01h.01', key: 'ac23bv' }],
    ['path', { d: 'M14 10.01h.01', key: '2wfrvf' }],
    ['path', { d: 'M14 14.01h.01', key: '8tw8yn' }],
    ['path', { d: 'M18 6v12', key: '1bcixs' }],
    ['path', { d: 'M6 6v12', key: 'vkc79e' }],
    ['rect', { x: '2', y: '6', width: '20', height: '12', rx: '2', key: '1wpnh2' }],
  ],
  'bangladeshi-taka': [
    ['path', { d: 'M6 5a2 2 0 0 1 4 0v12a4 4 0 0 0 8 0 2 2 0 0 0-4 0', key: '1rv5si' }],
    ['path', { d: 'M6 9h12', key: 'oae0tv' }],
  ],
  'banknote-arrow-down': [
    ['path', { d: 'M12 18H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5', key: 'x6cv4u' }],
    ['path', { d: 'm16 19 3 3 3-3', key: '1ibux0' }],
    ['path', { d: 'M18 12h.01', key: 'yjnet6' }],
    ['path', { d: 'M19 16v6', key: 'tddt3s' }],
    ['path', { d: 'M6 12h.01', key: 'c2rlol' }],
    ['circle', { cx: '12', cy: '12', r: '2', key: '1c9p78' }],
  ],
  'banknote-arrow-up': [
    ['path', { d: 'M12 18H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5', key: 'x6cv4u' }],
    ['path', { d: 'M18 12h.01', key: 'yjnet6' }],
    ['path', { d: 'M19 22v-6', key: 'qhmiwi' }],
    ['path', { d: 'm22 19-3-3-3 3', key: 'rn6bg2' }],
    ['path', { d: 'M6 12h.01', key: 'c2rlol' }],
    ['circle', { cx: '12', cy: '12', r: '2', key: '1c9p78' }],
  ],
  'banknote-check': [
    ['path', { d: 'M11.748 18H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v4.875', key: 't4e5a5' }],
    ['path', { d: 'm16 19 2 2 4-4', key: '1b14m6' }],
    ['path', { d: 'M18 12h.01', key: 'yjnet6' }],
    ['path', { d: 'M6 12h.01', key: 'c2rlol' }],
    ['circle', { cx: '12', cy: '12', r: '2', key: '1c9p78' }],
  ],
  'banknote-x': [
    ['path', { d: 'M13 18H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5', key: '16nib6' }],
    ['path', { d: 'm17 17 5 5', key: 'p7ous7' }],
    ['path', { d: 'M18 12h.01', key: 'yjnet6' }],
    ['path', { d: 'm22 17-5 5', key: 'gqnmv0' }],
    ['path', { d: 'M6 12h.01', key: 'c2rlol' }],
    ['circle', { cx: '12', cy: '12', r: '2', key: '1c9p78' }],
  ],
  banknote: [
    ['rect', { width: '20', height: '12', x: '2', y: '6', rx: '2', key: '9lu3g6' }],
    ['circle', { cx: '12', cy: '12', r: '2', key: '1c9p78' }],
    ['path', { d: 'M6 12h.01M18 12h.01', key: '113zkx' }],
  ],
  barcode: [
    ['path', { d: 'M3 5v14', key: '1nt18q' }],
    ['path', { d: 'M8 5v14', key: '1ybrkv' }],
    ['path', { d: 'M12 5v14', key: 's699le' }],
    ['path', { d: 'M17 5v14', key: 'ycjyhj' }],
    ['path', { d: 'M21 5v14', key: 'nzette' }],
  ],
  barrel: [
    ['path', { d: 'M10.5 2a34.5 34.5 0 0 0 0 20', key: 'tifh8c' }],
    ['path', { d: 'M13.5 2a34.5 34.5 0 0 1 0 20', key: 'pvdy9q' }],
    ['path', { d: 'M4.67 17h14.67', key: 'qzi5u0' }],
    ['path', { d: 'M4.67 7h14.67', key: '1fzc0z' }],
    [
      'path',
      {
        d: 'M6.23 3.06a19 19 0 0 0 0 17.88A2 2 0 0 0 8 22h8a2 2 0 0 0 1.77-1.06 19 19 0 0 0 0-17.88A2 2 0 0 0 16 2H8a2 2 0 0 0-1.77 1.06',
        key: 't7oqc',
      },
    ],
  ],
  baseball: [
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
    ['path', { d: 'M2 12A10 10 0 0 0 12 2', key: 'pwfdk6' }],
    ['path', { d: 'M22 12a10 10 0 0 0-10 10', key: '1bzzsr' }],
    ['path', { d: 'm11.5 8.5-2-2', key: '11qz3z' }],
    ['path', { d: 'm14.5 17.5-2-2', key: 'kr256c' }],
    ['path', { d: 'm17.5 14.5-2-2', key: '1jy2h9' }],
    ['path', { d: 'm8.5 11.5-2-2', key: '160ct8' }],
  ],
  baseline: [
    ['path', { d: 'M4 20h16', key: '14thso' }],
    ['path', { d: 'm6 16 6-12 6 12', key: '1b4byz' }],
    ['path', { d: 'M8 12h8', key: '1wcyev' }],
  ],
  basketball: [
    ['path', { d: 'M19 4.9 5 19.1', key: '11ljjf' }],
    ['path', { d: 'M2 12A10 10 0 0 0 12 2', key: 'pwfdk6' }],
    ['path', { d: 'M22 12a10 10 0 0 0-10 10', key: '1bzzsr' }],
    ['path', { d: 'm5 4.9 14 14.2', key: 'g75yt9' }],
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
  ],
  bath: [
    ['path', { d: 'M10 4 8 6', key: '1rru8s' }],
    ['path', { d: 'M17 19v2', key: 'ts1sot' }],
    ['path', { d: 'M2 12h20', key: '9i4pu4' }],
    ['path', { d: 'M7 19v2', key: '12npes' }],
    ['path', { d: 'M9 5 7.621 3.621A2.121 2.121 0 0 0 4 5v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5', key: '14ym8i' }],
  ],
  'battery-charging': [
    ['path', { d: 'm11 7-3 5h4l-3 5', key: 'b4a64w' }],
    ['path', { d: 'M14.856 6H16a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.935', key: 'lre1cr' }],
    ['path', { d: 'M22 14v-4', key: '14q9d5' }],
    ['path', { d: 'M5.14 18H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h2.936', key: '13q5k0' }],
  ],
  'battery-exclamation-point': [
    ['path', { d: 'M10 16h.01', key: '1bzywj' }],
    ['path', { d: 'M10 8v4', key: 'uo1tl8' }],
    ['path', { d: 'M14 6h2a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2', key: '1m83kb' }],
    ['path', { d: 'M22 14v-4', key: '14q9d5' }],
    ['path', { d: 'M6 18H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h2', key: 'h8lgfh' }],
  ],
  'battery-full': [
    ['path', { d: 'M10 10v4', key: '1mb2ec' }],
    ['path', { d: 'M14 10v4', key: '1nt88p' }],
    ['path', { d: 'M22 14v-4', key: '14q9d5' }],
    ['path', { d: 'M6 10v4', key: '1n77qd' }],
    ['rect', { x: '2', y: '6', width: '16', height: '12', rx: '2', key: '13zb55' }],
  ],
  'battery-low': [
    ['path', { d: 'M22 14v-4', key: '14q9d5' }],
    ['path', { d: 'M6 14v-4', key: '14a6bd' }],
    ['rect', { x: '2', y: '6', width: '16', height: '12', rx: '2', key: '13zb55' }],
  ],
  'battery-medium': [
    ['path', { d: 'M10 14v-4', key: 'suye4c' }],
    ['path', { d: 'M22 14v-4', key: '14q9d5' }],
    ['path', { d: 'M6 14v-4', key: '14a6bd' }],
    ['rect', { x: '2', y: '6', width: '16', height: '12', rx: '2', key: '13zb55' }],
  ],
  'battery-plus': [
    ['path', { d: 'M10 9v6', key: '17i7lo' }],
    ['path', { d: 'M12.543 6H16a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-3.605', key: 'o09yah' }],
    ['path', { d: 'M22 14v-4', key: '14q9d5' }],
    ['path', { d: 'M7 12h6', key: 'iekk3h' }],
    ['path', { d: 'M7.606 18H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h3.606', key: 'xyqvf1' }],
  ],
  battery: [
    ['path', { d: 'M22 14v-4', key: '14q9d5' }],
    ['rect', { x: '2', y: '6', width: '16', height: '12', rx: '2', key: '13zb55' }],
  ],
  'beach-ball': [
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
    ['path', { d: 'M19.07 4.93A10 4 135 0 0 4.93 19.07 10 4 135 0 0 19.07 4.93', key: '1iedf6' }],
  ],
  beaker: [
    ['path', { d: 'M4.5 3h15', key: 'c7n0jr' }],
    ['path', { d: 'M6 3v16a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V3', key: 'm1uhx7' }],
    ['path', { d: 'M6 14h12', key: '4cwo0f' }],
  ],
  'bean-off': [
    ['path', { d: 'M9 9c-.64.64-1.521.954-2.402 1.165A6 6 0 0 0 8 22a13.96 13.96 0 0 0 9.9-4.1', key: 'bq3udt' }],
    ['path', { d: 'M10.75 5.093A6 6 0 0 1 22 8c0 2.411-.61 4.68-1.683 6.66', key: '17ccse' }],
    ['path', { d: 'M5.341 10.62a4 4 0 0 0 6.487 1.208M10.62 5.341a4 4 0 0 1 2.039 2.04', key: 'uslog3' }],
    ['line', { x1: '2', x2: '22', y1: '2', y2: '22', key: 'a6p6uj' }],
  ],
  bean: [
    [
      'path',
      {
        d: 'M10.165 6.598C9.954 7.478 9.64 8.36 9 9s-1.521.954-2.402 1.165A6 6 0 0 0 8 22c7.732 0 14-6.268 14-14a6 6 0 0 0-11.835-1.402',
        key: 's4oye1',
      },
    ],
    ['path', { d: 'M5.341 10.62a4 4 0 1 0 5.279-5.28', key: '2cyri2' }],
  ],
  'bed-double': [
    ['path', { d: 'M2 20v-8a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v8', key: '1k78r4' }],
    ['path', { d: 'M4 10V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v4', key: 'fb3tl2' }],
    ['path', { d: 'M12 4v6', key: '1dcgq2' }],
    ['path', { d: 'M2 18h20', key: 'ajqnye' }],
  ],
  'bed-single': [
    ['path', { d: 'M3 20v-8a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v8', key: '1wm6mi' }],
    ['path', { d: 'M5 10V6a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v4', key: '4k93s5' }],
    ['path', { d: 'M3 18h18', key: '1h113x' }],
  ],
  bed: [
    ['path', { d: 'M2 4v16', key: 'vw9hq8' }],
    ['path', { d: 'M2 8h18a2 2 0 0 1 2 2v10', key: '1dgv2r' }],
    ['path', { d: 'M2 17h20', key: '18nfp3' }],
    ['path', { d: 'M6 8v9', key: '1yriud' }],
  ],
  'beef-off': [
    ['path', { d: 'M11.771 6.109a2.5 2.5 0 0 1 3.12 3.12', key: '3w1grc' }],
    ['path', { d: 'M17.852 12.185a6.5 6.5 0 0 0-9.035-9.04', key: '1xgl7b' }],
    ['path', { d: 'M18.013 18.013C15.029 20.349 10.831 22 7 22a3 3 0 0 1-2.68-1.66L2.4 16.5', key: '3m3yc0' }],
    ['path', { d: 'm18.5 6 2.19 4.5a6.48 6.48 0 0 1-.139 4.393', key: '1rvkn7' }],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
    [
      'path',
      {
        d: 'M6.355 6.37a7 7 0 0 0-.075.23c-1.1 3.13-.78 3.9-3.18 6.08A3 3 0 0 0 5 18c3.356 0 6.993-1.267 9.85-3.151',
        key: '54713r',
      },
    ],
  ],
  beef: [
    [
      'path',
      {
        d: 'M16.4 13.7A6.5 6.5 0 1 0 6.28 6.6c-1.1 3.13-.78 3.9-3.18 6.08A3 3 0 0 0 5 18c4 0 8.4-1.8 11.4-4.3',
        key: 'cisjcv',
      },
    ],
    [
      'path',
      {
        d: 'm18.5 6 1.754 3.5a6.48 6.48 0 0 1-1.854 8.2C15.4 20.2 11 22 7 22a3 3 0 0 1-2.68-1.66L2.4 16.5',
        key: 'hvizuk',
      },
    ],
    ['circle', { cx: '12.5', cy: '8.5', r: '2.5', key: '9738u8' }],
  ],
  'beer-off': [
    ['path', { d: 'M13 13v5', key: 'igwfh0' }],
    ['path', { d: 'M17 11.47V8', key: '16yw0g' }],
    ['path', { d: 'M17 11h1a3 3 0 0 1 2.745 4.211', key: '1xbt65' }],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
    ['path', { d: 'M5 8v12a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2v-3', key: 'c55o3e' }],
    ['path', { d: 'M7.536 7.535C6.766 7.649 6.154 8 5.5 8a2.5 2.5 0 0 1-1.768-4.268', key: '1ydug7' }],
    [
      'path',
      {
        d: 'M8.727 3.204C9.306 2.767 9.885 2 11 2c1.56 0 2 1.5 3 1.5s1.72-.5 2.5-.5a1 1 0 1 1 0 5c-.78 0-1.5-.5-2.5-.5a3.2 3.2 0 0 0-.842.12',
        key: '18bxhs',
      },
    ],
    ['path', { d: 'M9 14.6V18', key: '20ek98' }],
  ],
  beer: [
    ['path', { d: 'M17 11h1a3 3 0 0 1 0 6h-1', key: '1yp76v' }],
    ['path', { d: 'M9 12v6', key: '1u1cab' }],
    ['path', { d: 'M13 12v6', key: '1sugkk' }],
    [
      'path',
      {
        d: 'M14 7.5c-1 0-1.44.5-3 .5s-2-.5-3-.5-1.72.5-2.5.5a2.5 2.5 0 0 1 0-5c.78 0 1.57.5 2.5.5S9.44 2 11 2s2 1.5 3 1.5 1.72-.5 2.5-.5a2.5 2.5 0 0 1 0 5c-.78 0-1.5-.5-2.5-.5',
        key: '1dgom0',
      },
    ],
    ['path', { d: 'M5 8v12a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V8', key: '19jb7n' }],
  ],
  'belarusian-ruble': [
    ['path', { d: 'M3 16h10', key: '15ku69' }],
    ['path', { d: 'M6 12h9a4 4 0 0 1 0 8H7a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h7', key: '1d39ym' }],
  ],
  'bell-check': [
    ['path', { d: 'M10.268 21a2 2 0 0 0 3.464 0', key: 'vwvbt9' }],
    ['path', { d: 'm15 8 2 2 4-4', key: 'sbrgsm' }],
    ['path', { d: 'M16.86 4.482A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326', key: '1wlnd0' }],
    [
      'path',
      { d: 'M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673c-.531-.548-1.075-1.109-1.537-1.873', key: '1nr5kf' },
    ],
  ],
  'bell-dot': [
    ['path', { d: 'M10.268 21a2 2 0 0 0 3.464 0', key: 'vwvbt9' }],
    [
      'path',
      {
        d: 'M11.68 2.009A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673c-.824-.85-1.678-1.731-2.21-3.348',
        key: 'xaq59h',
      },
    ],
    ['circle', { cx: '18', cy: '5', r: '3', key: 'gq8acd' }],
  ],
  'bell-electric': [
    ['path', { d: 'M18.518 17.347A7 7 0 0 1 14 19', key: '1emhpo' }],
    ['path', { d: 'M18.8 4A11 11 0 0 1 20 9', key: '127b67' }],
    ['path', { d: 'M9 9h.01', key: '1q5me6' }],
    ['circle', { cx: '20', cy: '16', r: '2', key: '1v9bxh' }],
    ['circle', { cx: '9', cy: '9', r: '7', key: 'p2h5vp' }],
    ['rect', { x: '4', y: '16', width: '10', height: '6', rx: '2', key: 'bfnviv' }],
  ],
  'bell-minus': [
    ['path', { d: 'M10.268 21a2 2 0 0 0 3.464 0', key: 'vwvbt9' }],
    ['path', { d: 'M15 8h6', key: '8ybuxh' }],
    [
      'path',
      {
        d: 'M16.243 3.757A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673A9.4 9.4 0 0 1 18.667 12',
        key: 'bdwj86',
      },
    ],
  ],
  'bell-off': [
    ['path', { d: 'M10.268 21a2 2 0 0 0 3.464 0', key: 'vwvbt9' }],
    ['path', { d: 'M17 17H4a1 1 0 0 1-.74-1.673C4.59 13.956 6 12.499 6 8a6 6 0 0 1 .258-1.742', key: '178tsu' }],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
    ['path', { d: 'M8.668 3.01A6 6 0 0 1 18 8c0 2.687.77 4.653 1.707 6.05', key: '1hqiys' }],
  ],
  'bell-plus': [
    ['path', { d: 'M10.268 21a2 2 0 0 0 3.464 0', key: 'vwvbt9' }],
    ['path', { d: 'M15 8h6', key: '8ybuxh' }],
    ['path', { d: 'M18 5v6', key: 'g5ayrv' }],
    [
      'path',
      {
        d: 'M20.002 14.464a9 9 0 0 0 .738.863A1 1 0 0 1 20 17H4a1 1 0 0 1-.74-1.673C4.59 13.956 6 12.499 6 8a6 6 0 0 1 8.75-5.332',
        key: '1abcvy',
      },
    ],
  ],
  'bell-ring': [
    ['path', { d: 'M10.268 21a2 2 0 0 0 3.464 0', key: 'vwvbt9' }],
    ['path', { d: 'M22 8c0-2.3-.8-4.3-2-6', key: '5bb3ad' }],
    [
      'path',
      {
        d: 'M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326',
        key: '11g9vi',
      },
    ],
    ['path', { d: 'M4 2C2.8 3.7 2 5.7 2 8', key: 'tap9e0' }],
  ],
  bell: [
    ['path', { d: 'M10.268 21a2 2 0 0 0 3.464 0', key: 'vwvbt9' }],
    [
      'path',
      {
        d: 'M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326',
        key: '11g9vi',
      },
    ],
  ],
  'between-horizontal-end': [
    ['rect', { width: '13', height: '7', x: '3', y: '3', rx: '1', key: '11xb64' }],
    ['path', { d: 'm22 15-3-3 3-3', key: '26chmm' }],
    ['rect', { width: '13', height: '7', x: '3', y: '14', rx: '1', key: 'k6ky7n' }],
  ],
  'between-horizontal-start': [
    ['rect', { width: '13', height: '7', x: '8', y: '3', rx: '1', key: 'pkso9a' }],
    ['path', { d: 'm2 9 3 3-3 3', key: '1agib5' }],
    ['rect', { width: '13', height: '7', x: '8', y: '14', rx: '1', key: '1q5fc1' }],
  ],
  'between-vertical-end': [
    ['rect', { width: '7', height: '13', x: '3', y: '3', rx: '1', key: '1fdu0f' }],
    ['path', { d: 'm9 22 3-3 3 3', key: '17z65a' }],
    ['rect', { width: '7', height: '13', x: '14', y: '3', rx: '1', key: '1squn4' }],
  ],
  'between-vertical-start': [
    ['rect', { width: '7', height: '13', x: '3', y: '8', rx: '1', key: '1fjrkv' }],
    ['path', { d: 'm15 2-3 3-3-3', key: '1uh6eb' }],
    ['rect', { width: '7', height: '13', x: '14', y: '8', rx: '1', key: 'w3fjg8' }],
  ],
  'biceps-flexed': [
    [
      'path',
      {
        d: 'M12.409 13.017A5 5 0 0 1 22 15c0 3.866-4 7-9 7-4.077 0-8.153-.82-10.371-2.462-.426-.316-.631-.832-.62-1.362C2.118 12.723 2.627 2 10 2a3 3 0 0 1 3 3 2 2 0 0 1-2 2c-1.105 0-1.64-.444-2-1',
        key: '1pmlyh',
      },
    ],
    ['path', { d: 'M15 14a5 5 0 0 0-7.584 2', key: '5rb254' }],
    ['path', { d: 'M9.964 6.825C8.019 7.977 9.5 13 8 15', key: 'kbvsx9' }],
  ],
  binary: [
    ['rect', { x: '14', y: '14', width: '4', height: '6', rx: '2', key: 'p02svl' }],
    ['rect', { x: '6', y: '4', width: '4', height: '6', rx: '2', key: 'xm4xkj' }],
    ['path', { d: 'M6 20h4', key: '1i6q5t' }],
    ['path', { d: 'M14 10h4', key: 'ru81e7' }],
    ['path', { d: 'M6 14h2v6', key: '16z9wg' }],
    ['path', { d: 'M14 4h2v6', key: '1idq9u' }],
  ],
  binoculars: [
    ['path', { d: 'M10 10h4', key: 'tcdvrf' }],
    ['path', { d: 'M19 7V4a1 1 0 0 0-1-1h-2a1 1 0 0 0-1 1v3', key: '3apit1' }],
    [
      'path',
      {
        d: 'M20 21a2 2 0 0 0 2-2v-3.851c0-1.39-2-2.962-2-4.829V8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v11a2 2 0 0 0 2 2z',
        key: 'rhpgnw',
      },
    ],
    ['path', { d: 'M22 16H2', key: '142mmy' }],
    [
      'path',
      {
        d: 'M4 21a2 2 0 0 1-2-2v-3.851c0-1.39 2-2.962 2-4.829V8a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v11a2 2 0 0 1-2 2z',
        key: '104b3k',
      },
    ],
    ['path', { d: 'M9 7V4a1 1 0 0 0-1-1H6a1 1 0 0 0-1 1v3', key: '14fczp' }],
  ],
  biohazard: [
    ['circle', { cx: '12', cy: '11.9', r: '2', key: 'e8h31w' }],
    ['path', { d: 'M6.7 3.4c-.9 2.5 0 5.2 2.2 6.7C6.5 9 3.7 9.6 2 11.6', key: '17bolr' }],
    ['path', { d: 'm8.9 10.1 1.4.8', key: '15ezny' }],
    ['path', { d: 'M17.3 3.4c.9 2.5 0 5.2-2.2 6.7 2.4-1.2 5.2-.6 6.9 1.5', key: 'wtwa5u' }],
    ['path', { d: 'm15.1 10.1-1.4.8', key: '1r0b28' }],
    ['path', { d: 'M16.7 20.8c-2.6-.4-4.6-2.6-4.7-5.3-.2 2.6-2.1 4.8-4.7 5.2', key: 'm7qszh' }],
    ['path', { d: 'M12 13.9v1.6', key: 'zfyyim' }],
    ['path', { d: 'M13.5 5.4q-1.5-.3-3 0', key: 'acbbk9' }],
    ['path', { d: 'M17 16.4c.7-.7 1.2-1.6 1.5-2.5', key: '1rhjqw' }],
    ['path', { d: 'M5.5 13.9c.3.9.8 1.8 1.5 2.5', key: '8gsud3' }],
  ],
  bird: [
    ['path', { d: 'M16 7h.01', key: '1kdx03' }],
    ['path', { d: 'M3.4 18H12a8 8 0 0 0 8-8V7a4 4 0 0 0-7.28-2.3L2 20', key: 'oj1oa8' }],
    ['path', { d: 'm20 7 2 .5-2 .5', key: '12nv4d' }],
    ['path', { d: 'M10 18v3', key: '1yea0a' }],
    ['path', { d: 'M14 17.75V21', key: '1pymcb' }],
    ['path', { d: 'M7 18a6 6 0 0 0 3.84-10.61', key: '1npnn0' }],
  ],
  birdhouse: [
    ['path', { d: 'M12 18v4', key: 'jadmvz' }],
    ['path', { d: 'm17 18 1.956-11.468', key: 'l5n2ro' }],
    ['path', { d: 'm3 8 7.82-5.615a2 2 0 0 1 2.36 0L21 8', key: '1sy6n7' }],
    ['path', { d: 'M4 18h16', key: '19g7jn' }],
    ['path', { d: 'M7 18 5.044 6.532', key: '1uqdf2' }],
    ['circle', { cx: '12', cy: '10', r: '2', key: '1yojzk' }],
  ],
  bitcoin: [
    [
      'path',
      {
        d: 'M11.767 19.089c4.924.868 6.14-6.025 1.216-6.894m-1.216 6.894L5.86 18.047m5.908 1.042-.347 1.97m1.563-8.864c4.924.869 6.14-6.025 1.215-6.893m-1.215 6.893-3.94-.694m5.155-6.2L8.29 4.26m5.908 1.042.348-1.97M7.48 20.364l3.126-17.727',
        key: 'yr8idg',
      },
    ],
  ],
  blend: [
    ['circle', { cx: '15', cy: '9', r: '7', key: '1i12rt' }],
    ['circle', { cx: '9', cy: '15', r: '7', key: '19bs8k' }],
  ],
  blender: [
    [
      'path',
      {
        d: 'M8 14a2 2 0 0 0-1.963 1.615l-1.018 5.193A1 1 0 0 0 6 22h12a1 1 0 0 0 .981-1.192l-1.018-5.193A2 2 0 0 0 16 14z',
        key: '11zxmj',
      },
    ],
    ['path', { d: 'm17 2-1 12', key: 'nxm2fw' }],
    ['path', { d: 'M8.006 14 7 2', key: '13bxiv' }],
    ['path', { d: 'M7.565 8.787A5 5 0 0 0 12 8a5 5 0 0 1 4.56-.75', key: '1s61ad' }],
    ['path', { d: 'M19 2H5a2 2 0 0 0-2 2v5a2 2 0 0 0 .688 1.5', key: 'gel3rg' }],
    ['path', { d: 'M12 18h.01', key: 'mhygvu' }],
  ],
  blinds: [
    ['path', { d: 'M3 3h18', key: 'o7r712' }],
    ['path', { d: 'M20 7H8', key: 'gd2fo2' }],
    ['path', { d: 'M20 11H8', key: '1ynp89' }],
    ['path', { d: 'M10 19h10', key: '19hjk5' }],
    ['path', { d: 'M8 15h12', key: '1yqzne' }],
    ['path', { d: 'M4 3v14', key: 'fggqzn' }],
    ['circle', { cx: '4', cy: '19', r: '2', key: 'p3m9r0' }],
  ],
  blocks: [
    [
      'path',
      {
        d: 'M10 22V7a1 1 0 0 0-1-1H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5a1 1 0 0 0-1-1H2',
        key: '1ah6g2',
      },
    ],
    ['rect', { x: '14', y: '2', width: '8', height: '8', rx: '1', key: '88lufb' }],
  ],
  'bluetooth-connected': [
    ['path', { d: 'm7 7 10 10-5 5V2l5 5L7 17', key: '1q5490' }],
    ['line', { x1: '18', x2: '21', y1: '12', y2: '12', key: '1rsjjs' }],
    ['line', { x1: '3', x2: '6', y1: '12', y2: '12', key: '11yl8c' }],
  ],
  'bluetooth-off': [
    ['path', { d: 'm17 17-5 5V12l-5 5', key: 'v5aci6' }],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
    ['path', { d: 'M14.5 9.5 17 7l-5-5v4.5', key: '1kddfz' }],
  ],
  'bluetooth-searching': [
    ['path', { d: 'm7 7 10 10-5 5V2l5 5L7 17', key: '1q5490' }],
    ['path', { d: 'M20.83 14.83a4 4 0 0 0 0-5.66', key: 'k8tn1j' }],
    ['path', { d: 'M18 12h.01', key: 'yjnet6' }],
  ],
  bluetooth: [['path', { d: 'm7 7 10 10-5 5V2l5 5L7 17', key: '1q5490' }]],
  bolt: [
    [
      'path',
      {
        d: 'M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16',
        key: 'bp440h',
      },
    ],
    ['circle', { cx: '12', cy: '12', r: '4', key: '4exip2' }],
  ],
  bomb: [
    ['circle', { cx: '11', cy: '13', r: '9', key: 'hd149' }],
    ['path', { d: 'M14.35 4.65 16.3 2.7a2.41 2.41 0 0 1 3.4 0l1.6 1.6a2.4 2.4 0 0 1 0 3.4l-1.95 1.95', key: 'jp4j1b' }],
    ['path', { d: 'm22 2-1.5 1.5', key: 'ay92ug' }],
  ],
  'bone-fracture': [
    [
      'path',
      {
        d: 'M14 4.5a1 1 0 0 1 5 0 .5.5 0 0 0 .5.5 1 1 0 0 1 0 5c-.81 0-1.8-.7-2.5 0l-1.958 1.957a.15.15 0 0 1-.252-.072l-.493-2.07a.15.15 0 0 0-.111-.112l-2.072-.494a.15.15 0 0 1-.072-.252L14 7c.7-.7 0-1.69 0-2.5',
        key: '1c7o5b',
      },
    ],
    ['path', { d: 'm16 20-1-2', key: '5348lt' }],
    ['path', { d: 'm20 16-2-1', key: '2c7pv5' }],
    ['path', { d: 'm4 8 2 1', key: 'rpj1x4' }],
    ['path', { d: 'm8 4 1 2', key: '1r4zbp' }],
    [
      'path',
      {
        d: 'M9.698 14.19a.15.15 0 0 0 .112.112l2.074.489a.15.15 0 0 1 .072.252L10 17c-.7.7 0 1.69 0 2.5a1 1 0 0 1-5 0 .495.495 0 0 0-.5-.5 1 1 0 0 1 0-5c.81 0 1.8.7 2.5 0l1.956-1.957a.15.15 0 0 1 .252.072z',
        key: '3u61yx',
      },
    ],
  ],
  bone: [
    [
      'path',
      {
        d: 'M17 10c.7-.7 1.69 0 2.5 0a2.5 2.5 0 1 0 0-5 .5.5 0 0 1-.5-.5 2.5 2.5 0 1 0-5 0c0 .81.7 1.8 0 2.5l-7 7c-.7.7-1.69 0-2.5 0a2.5 2.5 0 0 0 0 5c.28 0 .5.22.5.5a2.5 2.5 0 1 0 5 0c0-.81-.7-1.8 0-2.5Z',
        key: 'w610uw',
      },
    ],
  ],
  'book-a': [
    [
      'path',
      { d: 'M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20', key: 'k3hazp' },
    ],
    ['path', { d: 'm8 13 4-7 4 7', key: '4rari8' }],
    ['path', { d: 'M9.1 11h5.7', key: '1gkovt' }],
  ],
  'book-audio': [
    ['path', { d: 'M12 6v7', key: '1f6ttz' }],
    ['path', { d: 'M16 8v3', key: 'gejaml' }],
    [
      'path',
      { d: 'M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20', key: 'k3hazp' },
    ],
    ['path', { d: 'M8 8v3', key: '1qzp49' }],
  ],
  'book-bookmark': [
    [
      'path',
      {
        d: 'M10 2v7.751a.25.25 0 0 0 .407.195l2.28-1.834a.5.5 0 0 1 .627 0l2.28 1.834A.25.25 0 0 0 16 9.751V2',
        key: 'n4y89t',
      },
    ],
    [
      'path',
      { d: 'M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20', key: 'k3hazp' },
    ],
  ],
  'book-check': [
    [
      'path',
      { d: 'M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20', key: 'k3hazp' },
    ],
    ['path', { d: 'm9 9.5 2 2 4-4', key: '1dth82' }],
  ],
  'book-copy': [
    ['path', { d: 'M5 7a2 2 0 0 0-2 2v11', key: '1yhqjt' }],
    ['path', { d: 'M5.803 18H5a2 2 0 0 0 0 4h9.5a.5.5 0 0 0 .5-.5V21', key: 'edzzo5' }],
    ['path', { d: 'M9 15V4a2 2 0 0 1 2-2h9.5a.5.5 0 0 1 .5.5v14a.5.5 0 0 1-.5.5H11a2 2 0 0 1 0-4h10', key: '1nwzrg' }],
  ],
  'book-dashed': [
    ['path', { d: 'M12 17h1.5', key: '1gkc67' }],
    ['path', { d: 'M12 22h1.5', key: '1my7sn' }],
    ['path', { d: 'M12 2h1.5', key: '19tvb7' }],
    ['path', { d: 'M17.5 22H19a1 1 0 0 0 1-1', key: '10akbh' }],
    ['path', { d: 'M17.5 2H19a1 1 0 0 1 1 1v1.5', key: '1vrfjs' }],
    ['path', { d: 'M20 14v3h-2.5', key: '1naeju' }],
    ['path', { d: 'M20 8.5V10', key: '1ctpfu' }],
    ['path', { d: 'M4 10V8.5', key: '1o3zg5' }],
    ['path', { d: 'M4 19.5V14', key: 'ob81pf' }],
    ['path', { d: 'M4 4.5A2.5 2.5 0 0 1 6.5 2H8', key: 's8vcyb' }],
    ['path', { d: 'M8 22H6.5a1 1 0 0 1 0-5H8', key: '1cu73q' }],
  ],
  'book-down': [
    ['path', { d: 'M12 13V7', key: 'h0r20n' }],
    [
      'path',
      { d: 'M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20', key: 'k3hazp' },
    ],
    ['path', { d: 'm9 10 3 3 3-3', key: 'zt5b4y' }],
  ],
  'book-exclamation-point': [
    ['path', { d: 'M12 13h.01', key: 'y0uutt' }],
    ['path', { d: 'M12 6v3', key: '1m4b9j' }],
    [
      'path',
      { d: 'M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20', key: 'k3hazp' },
    ],
  ],
  'book-headphones': [
    [
      'path',
      { d: 'M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20', key: 'k3hazp' },
    ],
    ['path', { d: 'M8 12v-2a4 4 0 0 1 8 0v2', key: '1vsqkj' }],
    ['circle', { cx: '15', cy: '12', r: '1', key: '1tmaij' }],
    ['circle', { cx: '9', cy: '12', r: '1', key: '1vctgf' }],
  ],
  'book-heart': [
    [
      'path',
      { d: 'M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20', key: 'k3hazp' },
    ],
    [
      'path',
      {
        d: 'M8.62 9.8A2.25 2.25 0 1 1 12 6.836a2.25 2.25 0 1 1 3.38 2.966l-2.626 2.856a.998.998 0 0 1-1.507 0z',
        key: '9v40y5',
      },
    ],
  ],
  'book-image': [
    ['path', { d: 'm20 13.7-2.1-2.1a2 2 0 0 0-2.8 0L9.7 17', key: 'q6ojf0' }],
    [
      'path',
      { d: 'M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20', key: 'k3hazp' },
    ],
    ['circle', { cx: '10', cy: '8', r: '2', key: '2qkj4p' }],
  ],
  'book-key': [
    ['path', { d: 'M13 2H6.5A2.5 2.5 0 0 0 4 4.5v15', key: '4azifu' }],
    ['path', { d: 'M17 2v6', key: 'qgmh37' }],
    ['path', { d: 'M17 4h2', key: '13vrzo' }],
    ['path', { d: 'M20 15.2V21a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20', key: '192hzx' }],
    ['circle', { cx: '17', cy: '10', r: '2', key: 'y0i25j' }],
  ],
  'book-lock': [
    ['path', { d: 'M18 6V4a2 2 0 1 0-4 0v2', key: '1aquzs' }],
    ['path', { d: 'M20 15v6a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20', key: '1rkj32' }],
    ['path', { d: 'M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H10', key: '18wgow' }],
    ['rect', { x: '12', y: '6', width: '8', height: '5', rx: '1', key: '73l30o' }],
  ],
  'book-minus': [
    [
      'path',
      { d: 'M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20', key: 'k3hazp' },
    ],
    ['path', { d: 'M9 10h6', key: '9gxzsh' }],
  ],
  'book-open-check': [
    ['path', { d: 'M12 5v16', key: '1f6ucr' }],
    ['path', { d: 'm16 12 2 2 4-4', key: 'mdajum' }],
    [
      'path',
      {
        d: 'M22 6V5a2 2 0 0 0-1.999-2L16 3.002A5 5 0 0 0 12 5a5 5 0 0 0-4-2H4a2 2 0 0 0-2 2v12a2 2 0 0 0 1.999 2H8a5 5 0 0 1 4 2 5 5 0 0 1 4-2h4.001A2 2 0 0 0 22 17v-1.344',
        key: 'wuos2k',
      },
    ],
  ],
  'book-open-text': [
    ['path', { d: 'M12 5v16', key: '1f6ucr' }],
    ['path', { d: 'M16 13h2', key: 'weia3s' }],
    ['path', { d: 'M16 9h2', key: '1n7gjm' }],
    [
      'path',
      {
        d: 'M20.001 19A2 2 0 0 0 22 17V5a2 2 0 0 0-1.999-2L16 3.002A5 5 0 0 0 12 5a5 5 0 0 0-4-2H4a2 2 0 0 0-2 2v12a2 2 0 0 0 1.999 2H8a5 5 0 0 1 4 2 5 5 0 0 1 4-2z',
        key: '1hjely',
      },
    ],
    ['path', { d: 'M6 13h2', key: '1cckiz' }],
    ['path', { d: 'M6 9h2', key: '1k7j9f' }],
  ],
  'book-open': [
    ['path', { d: 'M12 5v16', key: '1f6ucr' }],
    [
      'path',
      {
        d: 'M20.001 19A2 2 0 0 0 22 17V5a2 2 0 0 0-1.999-2L16 3.002A5 5 0 0 0 12 5a5 5 0 0 0-4-2H4a2 2 0 0 0-2 2v12a2 2 0 0 0 1.999 2H8a5 5 0 0 1 4 2 5 5 0 0 1 4-2z',
        key: '1hjely',
      },
    ],
  ],
  'book-plus': [
    ['path', { d: 'M12 7v6', key: 'lw1j43' }],
    [
      'path',
      { d: 'M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20', key: 'k3hazp' },
    ],
    ['path', { d: 'M9 10h6', key: '9gxzsh' }],
  ],
  'book-search': [
    ['path', { d: 'M11 22H5.5a1 1 0 0 1 0-5h4.501', key: 'mcbepb' }],
    ['path', { d: 'm21 22-1.879-1.878', key: '12q7x1' }],
    ['path', { d: 'M3 19.5v-15A2.5 2.5 0 0 1 5.5 2H18a1 1 0 0 1 1 1v8', key: 'olfd5n' }],
    ['circle', { cx: '17', cy: '18', r: '3', key: '82mm0e' }],
  ],
  'book-text': [
    [
      'path',
      { d: 'M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20', key: 'k3hazp' },
    ],
    ['path', { d: 'M8 11h8', key: 'vwpz6n' }],
    ['path', { d: 'M8 7h6', key: '1f0q6e' }],
  ],
  'book-type': [
    ['path', { d: 'M10 13h4', key: 'ytezjc' }],
    ['path', { d: 'M12 6v7', key: '1f6ttz' }],
    ['path', { d: 'M16 8V6H8v2', key: 'x8j6u4' }],
    [
      'path',
      { d: 'M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20', key: 'k3hazp' },
    ],
  ],
  'book-up-2': [
    ['path', { d: 'M12 13V7', key: 'h0r20n' }],
    ['path', { d: 'M18 2h1a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20', key: '161d7n' }],
    ['path', { d: 'M4 19.5v-15A2.5 2.5 0 0 1 6.5 2', key: '1lorq7' }],
    ['path', { d: 'm9 10 3-3 3 3', key: '11gsxs' }],
    ['path', { d: 'm9 5 3-3 3 3', key: 'l8vdw6' }],
  ],
  'book-up': [
    ['path', { d: 'M12 13V7', key: 'h0r20n' }],
    [
      'path',
      { d: 'M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20', key: 'k3hazp' },
    ],
    ['path', { d: 'm9 10 3-3 3 3', key: '11gsxs' }],
  ],
  'book-user': [
    ['path', { d: 'M15 13a3 3 0 1 0-6 0', key: '10j68g' }],
    [
      'path',
      { d: 'M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20', key: 'k3hazp' },
    ],
    ['circle', { cx: '12', cy: '8', r: '2', key: '1822b1' }],
  ],
  'book-x': [
    ['path', { d: 'm14.5 7.5-5 5', key: '3lb6iw' }],
    [
      'path',
      { d: 'M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20', key: 'k3hazp' },
    ],
    ['path', { d: 'm9.5 7.5 5 5', key: 'ko136h' }],
  ],
  book: [
    [
      'path',
      { d: 'M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20', key: 'k3hazp' },
    ],
  ],
  'bookmark-check': [
    [
      'path',
      {
        d: 'M17 3a2 2 0 0 1 2 2v15a1 1 0 0 1-1.496.868l-4.512-2.578a2 2 0 0 0-1.984 0l-4.512 2.578A1 1 0 0 1 5 20V5a2 2 0 0 1 2-2z',
        key: 'oz39mx',
      },
    ],
    ['path', { d: 'm9 10 2 2 4-4', key: '1gnqz4' }],
  ],
  'bookmark-minus': [
    ['path', { d: 'M15 10H9', key: 'o6yqo3' }],
    [
      'path',
      {
        d: 'M17 3a2 2 0 0 1 2 2v15a1 1 0 0 1-1.496.868l-4.512-2.578a2 2 0 0 0-1.984 0l-4.512 2.578A1 1 0 0 1 5 20V5a2 2 0 0 1 2-2z',
        key: 'oz39mx',
      },
    ],
  ],
  'bookmark-off': [
    [
      'path',
      { d: 'M19 19v1a1 1 0 0 1-1.496.868l-4.512-2.578a2 2 0 0 0-1.984 0l-4.512 2.578A1 1 0 0 1 5 20V5', key: 'nigmce' },
    ],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
    ['path', { d: 'M8.656 3H17a2 2 0 0 1 2 2v8.344', key: 'hlvsa' }],
  ],
  'bookmark-plus': [
    ['path', { d: 'M12 7v6', key: 'lw1j43' }],
    ['path', { d: 'M15 10H9', key: 'o6yqo3' }],
    [
      'path',
      {
        d: 'M17 3a2 2 0 0 1 2 2v15a1 1 0 0 1-1.496.868l-4.512-2.578a2 2 0 0 0-1.984 0l-4.512 2.578A1 1 0 0 1 5 20V5a2 2 0 0 1 2-2z',
        key: 'oz39mx',
      },
    ],
  ],
  'bookmark-x': [
    ['path', { d: 'm14.5 7.5-5 5', key: '3lb6iw' }],
    [
      'path',
      {
        d: 'M17 3a2 2 0 0 1 2 2v15a1 1 0 0 1-1.496.868l-4.512-2.578a2 2 0 0 0-1.984 0l-4.512 2.578A1 1 0 0 1 5 20V5a2 2 0 0 1 2-2z',
        key: 'oz39mx',
      },
    ],
    ['path', { d: 'm9.5 7.5 5 5', key: 'ko136h' }],
  ],
  bookmark: [
    [
      'path',
      {
        d: 'M17 3a2 2 0 0 1 2 2v15a1 1 0 0 1-1.496.868l-4.512-2.578a2 2 0 0 0-1.984 0l-4.512 2.578A1 1 0 0 1 5 20V5a2 2 0 0 1 2-2z',
        key: 'oz39mx',
      },
    ],
  ],
  'boom-box': [
    ['path', { d: 'M4 9V5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v4', key: 'vvzvr1' }],
    ['path', { d: 'M8 8v1', key: 'xcqmfk' }],
    ['path', { d: 'M12 8v1', key: '1rj8u4' }],
    ['path', { d: 'M16 8v1', key: '1q12zr' }],
    ['rect', { width: '20', height: '12', x: '2', y: '9', rx: '2', key: 'igpb89' }],
    ['circle', { cx: '8', cy: '15', r: '2', key: 'fa4a8s' }],
    ['circle', { cx: '16', cy: '15', r: '2', key: '14c3ya' }],
  ],
  'bot-check': [
    ['path', { d: 'M12 8V4H8', key: 'hb8ula' }],
    ['path', { d: 'M15 13v2', key: '1xurst' }],
    ['path', { d: 'm16 19 2 2 4-4', key: '1b14m6' }],
    ['path', { d: 'M2 14h2', key: 'vft8re' }],
    ['path', { d: 'M20 13.5V10a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h6', key: 'an07k9' }],
    ['path', { d: 'M9 13v2', key: 'rq6x2g' }],
  ],
  'bot-message-square': [
    ['path', { d: 'M12 6V2H8', key: '1155em' }],
    ['path', { d: 'M15 11v2', key: 'i11awn' }],
    ['path', { d: 'M2 12h2', key: '1t8f8n' }],
    ['path', { d: 'M20 12h2', key: '1q8mjw' }],
    [
      'path',
      {
        d: 'M20 16a2 2 0 0 1-2 2H8.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 4 20.286V8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2z',
        key: '11gyqh',
      },
    ],
    ['path', { d: 'M9 11v2', key: '1ueba0' }],
  ],
  'bot-minus': [
    ['path', { d: 'M12 8V4H8', key: 'hb8ula' }],
    ['path', { d: 'M15 13v2', key: '1xurst' }],
    ['path', { d: 'M2 14h2', key: 'vft8re' }],
    ['path', { d: 'M20 15v-5a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h6', key: '5iynrh' }],
    ['path', { d: 'M22 19h-6', key: 'vcuq98' }],
    ['path', { d: 'M9 13v2', key: 'rq6x2g' }],
  ],
  'bot-off': [
    ['path', { d: 'M13.67 8H18a2 2 0 0 1 2 2v4.33', key: '7az073' }],
    ['path', { d: 'M2 14h2', key: 'vft8re' }],
    ['path', { d: 'M20 14h2', key: '4cs60a' }],
    ['path', { d: 'M22 22 2 2', key: '1r8tn9' }],
    ['path', { d: 'M8 8H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h12a2 2 0 0 0 1.414-.586', key: 's09a7a' }],
    ['path', { d: 'M9 13v2', key: 'rq6x2g' }],
    ['path', { d: 'M9.67 4H12v2.33', key: '110xot' }],
  ],
  'bot-plus': [
    ['path', { d: 'M12 8V4H8', key: 'hb8ula' }],
    ['path', { d: 'M15 13v2', key: '1xurst' }],
    ['path', { d: 'M19 16v6', key: 'tddt3s' }],
    ['path', { d: 'M2 14h2', key: 'vft8re' }],
    ['path', { d: 'M20 12v-2a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h6', key: '16b5ml' }],
    ['path', { d: 'M22 19h-6', key: 'vcuq98' }],
    ['path', { d: 'M9 13v2', key: 'rq6x2g' }],
  ],
  'bot-x': [
    ['path', { d: 'M12 8V4H8', key: 'hb8ula' }],
    ['path', { d: 'M15 13v1.5', key: '1cqul7' }],
    ['path', { d: 'm18 17 4 4', key: 'rnj108' }],
    ['path', { d: 'M2 14h2', key: 'vft8re' }],
    ['path', { d: 'M20 13.5V10a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h8', key: '1migxc' }],
    ['path', { d: 'm22 17-4 4', key: '12m3u6' }],
    ['path', { d: 'M9 13v2', key: 'rq6x2g' }],
  ],
  bot: [
    ['path', { d: 'M12 8V4H8', key: 'hb8ula' }],
    ['rect', { width: '16', height: '12', x: '4', y: '8', rx: '2', key: 'enze0r' }],
    ['path', { d: 'M2 14h2', key: 'vft8re' }],
    ['path', { d: 'M20 14h2', key: '4cs60a' }],
    ['path', { d: 'M15 13v2', key: '1xurst' }],
    ['path', { d: 'M9 13v2', key: 'rq6x2g' }],
  ],
  'bottle-wine': [
    [
      'path',
      {
        d: 'M10 3a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v2a6 6 0 0 0 1.2 3.6l.6.8A6 6 0 0 1 17 13v8a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1v-8a6 6 0 0 1 1.2-3.6l.6-.8A6 6 0 0 0 10 5z',
        key: 'blqgoc',
      },
    ],
    ['path', { d: 'M17 13h-4a1 1 0 0 0-1 1v3a1 1 0 0 0 1 1h4', key: '43jbee' }],
  ],
  'bow-arrow': [
    ['path', { d: 'M17 3h4v4', key: '19p9u1' }],
    ['path', { d: 'M18.575 11.082a13 13 0 0 1 1.048 9.027 1.17 1.17 0 0 1-1.914.597L14 17', key: '12t3w9' }],
    ['path', { d: 'M7 10 3.29 6.29a1.17 1.17 0 0 1 .6-1.91 13 13 0 0 1 9.03 1.05', key: 'ogng5l' }],
    [
      'path',
      {
        d: 'M7 14a1.7 1.7 0 0 0-1.207.5l-2.646 2.646A.5.5 0 0 0 3.5 18H5a1 1 0 0 1 1 1v1.5a.5.5 0 0 0 .854.354L9.5 18.207A1.7 1.7 0 0 0 10 17v-2a1 1 0 0 0-1-1z',
        key: '8v3fy2',
      },
    ],
    ['path', { d: 'M9.707 14.293 21 3', key: 'ydm3bn' }],
  ],
  'bowl-chopsticks': [
    ['path', { d: 'm14 12 4-9', key: '3bo381' }],
    ['path', { d: 'm22 5-4 7', key: 'j05v58' }],
    ['path', { d: 'M4 12a1 1 0 0 0-.99 1.133A9 9 0 0 0 12 21a9 9 0 0 0 8.99-7.867A1 1 0 0 0 20 12z', key: 'rqve5' }],
    ['path', { d: 'M5 11.95a3.5 3.5 0 1 1 5 0', key: 'natqt0' }],
    ['path', { d: 'M7 21h10', key: '1b0cd5' }],
  ],
  bowling: [
    ['path', { d: 'M10 14h.01', key: 'ssrbsk' }],
    ['path', { d: 'M11.09 6.07a8 8 0 1 0 .32 15.81', key: 'awu32r' }],
    [
      'path',
      {
        d: 'M15 5c0 1.5 1 2 1 4s-2 4-2 7c0 3.057 1.11 4.945 1.633 5.666a.85.85 0 0 0 .696.334h3.257a.85.85 0 0 0 .68-.315C20.812 20.98 22 19.084 22 16c0-3-2-5-2-7s1-2.5 1-4a3 3 0 0 0-6 0',
        key: 'jgu4j3',
      },
    ],
    ['path', { d: 'M16 9h4', key: '6lmw2d' }],
    ['path', { d: 'M6 13h.01', key: '11u803' }],
    ['path', { d: 'M9 10h.01', key: 'qbtxuw' }],
  ],
  'box-dashed': [
    ['path', { d: 'M12 12v3', key: '158kv8' }],
    ['path', { d: 'M12 22v-3', key: 'kmzjlo' }],
    ['path', { d: 'm18.268 18.732 1.732-1a2 2 0 0 0 1-1.733V14', key: 'dtycvy' }],
    ['path', { d: 'M20.7 7 18 8.552', key: '8x07o6' }],
    ['path', { d: 'M21 10V8a2 2 0 0 0-1-1.73l-1.732-1', key: '1atzsg' }],
    ['path', { d: 'M3 10V8a2 2 0 0 1 1-1.73l1.732-1', key: '11auha' }],
    ['path', { d: 'M3.3 7 6 8.552', key: 'xa95ks' }],
    ['path', { d: 'm5.732 18.732-1.732-1A2 2 0 0 1 3 16v-2', key: 'do80wu' }],
    ['path', { d: 'm9.268 20.732 1.732 1a2 2 0 0 0 2-.002l1.732-.998', key: 'woqksy' }],
    ['path', { d: 'm9.268 3.27 1.732-1a2 2 0 0 1 2 0l1.732 1', key: '1d2hys' }],
    ['path', { d: 'm9.468 10.54 2.533 1.462 2.533-1.463', key: '1jpway' }],
  ],
  box: [
    [
      'path',
      {
        d: 'M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z',
        key: 'hh9hay',
      },
    ],
    ['path', { d: 'm3.3 7 8.7 5 8.7-5', key: 'g66t2b' }],
    ['path', { d: 'M12 22V12', key: 'd0xqtd' }],
  ],
  'boxes-linked': [
    ['path', { d: 'M14 6h2a2 2 0 0 1 2 2v5', key: 'dpdf3h' }],
    ['path', { d: 'M14.21 15.202 18 17.4V22', key: '643eh2' }],
    [
      'path',
      {
        d: 'M14.796 14.611A1.6 1.6 0 0 0 14 15.995v3.013a1.6 1.6 0 0 0 .797 1.384l2.4 1.392a1.6 1.6 0 0 0 1.606 0l2.4-1.392A1.6 1.6 0 0 0 22 19.008v-3.013a1.6 1.6 0 0 0-.796-1.384l-2.4-1.394a1.6 1.6 0 0 0-1.514-.051z',
        key: 'g76p55',
      },
    ],
    ['path', { d: 'm18 17.4 3.79-2.198', key: '9mu234' }],
    ['path', { d: 'M2.21 4.202 6 6.4V16a2 2 0 0 0 2 2h2', key: '1qwzoc' }],
    [
      'path',
      {
        d: 'M2.796 3.611A1.6 1.6 0 0 0 2 4.995v3.013a1.6 1.6 0 0 0 .797 1.384l2.4 1.392a1.6 1.6 0 0 0 1.606 0l2.4-1.392A1.6 1.6 0 0 0 10 8.008V4.995a1.6 1.6 0 0 0-.796-1.384l-2.4-1.394a1.6 1.6 0 0 0-1.514-.052z',
        key: 'cbb3m8',
      },
    ],
    ['path', { d: 'm6 6.4 3.79-2.198', key: '11cxrz' }],
  ],
  boxes: [
    [
      'path',
      {
        d: 'M2.97 12.92A2 2 0 0 0 2 14.63v3.24a2 2 0 0 0 .97 1.71l3 1.8a2 2 0 0 0 2.06 0L12 19v-5.5l-5-3z',
        key: '1qlbk4',
      },
    ],
    ['path', { d: 'm7 16.5-4.74-2.85', key: '1o9zyk' }],
    ['path', { d: 'm7 16.5 5-3', key: 'va8pkn' }],
    ['path', { d: 'M7 16.5v5.17', key: 'jnp8gn' }],
    [
      'path',
      {
        d: 'M12 13.5V19l3.97 2.38a2 2 0 0 0 2.06 0l3-1.8a2 2 0 0 0 .97-1.71v-3.24a2 2 0 0 0-.97-1.71L17 10.5z',
        key: '5rf302',
      },
    ],
    ['path', { d: 'm17 16.5-5-3', key: '8arw3v' }],
    ['path', { d: 'm17 16.5 4.74-2.85', key: '8rfmw' }],
    ['path', { d: 'M17 16.5v5.17', key: 'k6z78m' }],
    [
      'path',
      { d: 'M7.97 4.42A2 2 0 0 0 7 6.13v4.37l5 3 5-3V6.13a2 2 0 0 0-.97-1.71l-3-1.8a2 2 0 0 0-2.06 0z', key: 'l0qva1' },
    ],
    ['path', { d: 'M12 8 7.26 5.15', key: '1vbdud' }],
    ['path', { d: 'm12 8 4.74-2.85', key: '3rx089' }],
    ['path', { d: 'M12 13.5V8', key: '1io7kd' }],
  ],
  'boxing-glove': [
    ['path', { d: 'M12 17h3', key: '1mnd5v' }],
    [
      'path',
      {
        d: 'M5 7a2 2 0 0 0-2 2v2.5a5.5 5.5 0 0 0 4.1 5.32c.501.132.9.554.9 1.072V20a2 2 0 0 0 2 2h7a2 2 0 0 0 2-2v-2a1 1 0 0 1 .293-.707C20.293 16.293 21 14 21 12V7a5 5 0 0 0-5-5h-4a5 5 0 0 0-5 5z',
        key: 'nlcnz0',
      },
    ],
    ['path', { d: 'M7 7v4', key: '1gekpm' }],
  ],
  'braces-sigma': [
    [
      'path',
      {
        d: 'M15 9a1 1 0 0 0-.999-1H9.499a.5.5 0 0 0-.416.777l1.774 2.67a1 1 0 0 1 0 1.107l-1.774 2.67a.5.5 0 0 0 .416.776h4.602a.9.9 0 0 0 .9-.9',
        key: '10paw0',
      },
    ],
    ['path', { d: 'M17 21h1a2 2 0 0 0 2-2v-5a2 2 0 0 1 2-2 2 2 0 0 1-2-2V5a2 2 0 0 0-2-2h-1', key: '19ju8b' }],
    ['path', { d: 'M7 3H6a2 2 0 0 0-2 2v5a2 2 0 0 1-2 2 2 2 0 0 1 2 2v5a2 2 0 0 0 2 2h1', key: '79pygl' }],
  ],
  braces: [
    ['path', { d: 'M8 3H7a2 2 0 0 0-2 2v5a2 2 0 0 1-2 2 2 2 0 0 1 2 2v5c0 1.1.9 2 2 2h1', key: 'ezmyqa' }],
    ['path', { d: 'M16 21h1a2 2 0 0 0 2-2v-5c0-1.1.9-2 2-2a2 2 0 0 1-2-2V5a2 2 0 0 0-2-2h-1', key: 'e1hn23' }],
  ],
  brackets: [
    ['path', { d: 'M16 3h3a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1h-3', key: '1kt8lf' }],
    ['path', { d: 'M8 21H5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h3', key: 'gduv9' }],
  ],
  'brain-circuit': [
    ['path', { d: 'M12 13h4', key: '1ku699' }],
    ['path', { d: 'M12 18h6a2 2 0 0 1 2 2v1', key: '105ag5' }],
    ['path', { d: 'M12 8h8', key: '1lhi5i' }],
    ['path', { d: 'M12 9a4.17 4.17 0 0 1-3 4', key: 'yn8q3b' }],
    ['path', { d: 'M16 8V5a2 2 0 0 1 2-2', key: 'u6izg6' }],
    ['path', { d: 'M6 18a4 4 0 0 1-2-7.465', key: '1rafy3' }],
    ['path', { d: 'M6.004 5.125a4 4 0 0 0-2.526 5.77', key: '1ts0zl' }],
    ['path', { d: 'M6.294 6.294A3 3 0 1 1 12 5v13a4 4 0 1 1-7.967-.518', key: '153aqy' }],
    ['circle', { cx: '16', cy: '13', r: '.5', fill: 'currentColor', key: '171pis' }],
    ['circle', { cx: '18', cy: '3', r: '.5', fill: 'currentColor', key: '18rz9o' }],
    ['circle', { cx: '20', cy: '21', r: '.5', fill: 'currentColor', key: 'bowvmt' }],
    ['circle', { cx: '20', cy: '8', r: '.5', fill: 'currentColor', key: '1hyp5r' }],
  ],
  'brain-cog': [
    ['path', { d: 'm10.852 14.772-.383.923', key: '11vil6' }],
    ['path', { d: 'm10.852 9.228-.383-.923', key: '1fjppe' }],
    ['path', { d: 'm13.148 14.772.382.924', key: 'je3va1' }],
    ['path', { d: 'm13.53 8.305-.382.923', key: '159shc' }],
    ['path', { d: 'm14.772 10.852.923-.383', key: 'k9m8cz' }],
    ['path', { d: 'm14.772 13.148.923.383', key: '1xvhww' }],
    ['path', { d: 'M17.997 5.125a4 4 0 0 1 2.526 5.77', key: 'iwvgf7' }],
    ['path', { d: 'M18 18a4 4 0 0 0 2-7.464', key: 'efp6ie' }],
    ['path', { d: 'M4.033 17.483A4 4 0 0 0 11.46 20c.184-.31.896-.31 1.076 0a4 4 0 0 0 7.43-2.517', key: '1nh8r6' }],
    ['path', { d: 'M6 18a4 4 0 0 1-2-7.464', key: 'k1g0md' }],
    ['path', { d: 'M6.002 5.125a4 4 0 0 0-2.525 5.77', key: '196rzk' }],
    [
      'path',
      {
        d: 'M6.293 6.294a3 3 0 0 1-.287-1.098l-.004-.07a3 3 0 0 1 5.968-.543c.05.02.057.01.059 0a3 3 0 0 1 5.968.542l-.004.071a3 3 0 0 1-.287 1.098',
        key: 'v6ezvc',
      },
    ],
    ['path', { d: 'm9.228 10.852-.923-.383', key: '1wtb30' }],
    ['path', { d: 'm9.228 13.148-.923.383', key: '1a830x' }],
    ['circle', { cx: '12', cy: '12', r: '3', key: '1v7zrd' }],
  ],
  'brain-off': [
    ['path', { d: 'M12 18v-6', key: '17g6i2' }],
    ['path', { d: 'M12 5v1.344', key: 'tksvkr' }],
    ['path', { d: 'M17.707 6.293A3 3 0 1 0 12 5a3 3 0 0 0-4.124-2.781', key: 'xmemlz' }],
    ['path', { d: 'M17.997 5.125a4 4 0 0 1 2.526 5.77', key: 'iwvgf7' }],
    ['path', { d: 'M19.644 19.644A4 4 0 0 1 12 18a4 4 0 1 1-7.967-.517', key: 'kua3eo' }],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
    ['path', { d: 'M20 10.536a4 4 0 0 1 1.533 5.34', key: 'ztkxqk' }],
    ['path', { d: 'M3.477 10.895a4 4 0 0 1 1.876-5.542', key: 'cpwgie' }],
    ['path', { d: 'M6 18a4 4 0 0 1-2-7.464', key: 'k1g0md' }],
    ['path', { d: 'M9 13a4.17 4.17 0 0 0 2.166-1.5 4 4 0 0 0 .138-.196', key: '8pojla' }],
  ],
  brain: [
    ['path', { d: 'M12 18V5', key: 'adv99a' }],
    ['path', { d: 'M15 13a4.17 4.17 0 0 1-3-4 4.17 4.17 0 0 1-3 4', key: '1e3is1' }],
    ['path', { d: 'M17.707 6.294A3 3 0 1 0 12 5a3 3 0 1 0-5.707 1.294', key: '8yzyd4' }],
    ['path', { d: 'M17.996 5.125a4 4 0 0 1 2.526 5.77', key: 's06k2q' }],
    ['path', { d: 'M18 18a4 4 0 0 0 2-7.465', key: '152b8r' }],
    ['path', { d: 'M19.967 17.482a4 4 0 1 1-7.967.517 4 4 0 1 1-7.967-.517', key: '1nnhda' }],
    ['path', { d: 'M6 18a4 4 0 0 1-2-7.465', key: '1rafy3' }],
    ['path', { d: 'M6.004 5.125a4 4 0 0 0-2.526 5.77', key: '1ts0zl' }],
  ],
  'brick-wall-fire': [
    ['path', { d: 'M16 3v2.107', key: 'gq8xun' }],
    [
      'path',
      {
        d: 'M17 9c1 3 2.5 3.5 3.5 4.5A5 5 0 0 1 22 17a5 5 0 0 1-10 0c0-.3 0-.6.1-.9a2 2 0 1 0 3.3-2C13 11.5 16 9 17 9',
        key: '1l2pih',
      },
    ],
    ['path', { d: 'M21 8.274V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h3.938', key: 'jrnqjp' }],
    ['path', { d: 'M3 15h5.253', key: 'xqg7rb' }],
    ['path', { d: 'M3 9h8.228', key: '1ppb70' }],
    ['path', { d: 'M8 15v6', key: '1stoo3' }],
    ['path', { d: 'M8 3v6', key: 'vlvjmk' }],
  ],
  'brick-wall-shield': [
    ['path', { d: 'M12 9v1.258', key: 'iwpddn' }],
    ['path', { d: 'M16 3v5.46', key: 'd7ew98' }],
    ['path', { d: 'M21 9.118V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h5.75', key: '137t5x' }],
    [
      'path',
      {
        d: 'M22 17.5c0 2.499-1.75 3.749-3.83 4.474a.5.5 0 0 1-.335-.005c-2.085-.72-3.835-1.97-3.835-4.47V14a.5.5 0 0 1 .5-.499c1 0 2.25-.6 3.12-1.36a.6.6 0 0 1 .76-.001c.875.765 2.12 1.36 3.12 1.36a.5.5 0 0 1 .5.5z',
        key: '16j3tf',
      },
    ],
    ['path', { d: 'M3 15h7', key: '1qldh6' }],
    ['path', { d: 'M3 9h12.142', key: '1yjd6m' }],
    ['path', { d: 'M8 15v6', key: '1stoo3' }],
    ['path', { d: 'M8 3v6', key: 'vlvjmk' }],
  ],
  'brick-wall': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['path', { d: 'M12 9v6', key: '199k2o' }],
    ['path', { d: 'M16 15v6', key: '8rj2es' }],
    ['path', { d: 'M16 3v6', key: '1j6rpj' }],
    ['path', { d: 'M3 15h18', key: '5xshup' }],
    ['path', { d: 'M3 9h18', key: '1pudct' }],
    ['path', { d: 'M8 15v6', key: '1stoo3' }],
    ['path', { d: 'M8 3v6', key: 'vlvjmk' }],
  ],
  bridge: [
    ['path', { d: 'M10 9.728V16', key: 'o67grx' }],
    ['path', { d: 'M14 9.728V16', key: 'podb55' }],
    ['path', { d: 'M18 20V4', key: 'o2hl4u' }],
    ['path', { d: 'm22 11-4-4A7.5 7.5 0 0 1 6 7l-4 4', key: 'uc7s7' }],
    ['path', { d: 'M22 16H2', key: '142mmy' }],
    ['path', { d: 'M6 20V4', key: '1w1bmo' }],
  ],
  'briefcase-business': [
    ['path', { d: 'M12 12h.01', key: '1mp3jc' }],
    ['path', { d: 'M16 6V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2', key: '1ksdt3' }],
    ['path', { d: 'M22 13a18.15 18.15 0 0 1-20 0', key: '12hx5q' }],
    ['rect', { width: '20', height: '14', x: '2', y: '6', rx: '2', key: 'i6l2r4' }],
  ],
  'briefcase-conveyor-belt': [
    ['path', { d: 'M10 20v2', key: '1n8e1g' }],
    ['path', { d: 'M14 20v2', key: '1lq872' }],
    ['path', { d: 'M18 20v2', key: '10uadw' }],
    ['path', { d: 'M21 20H3', key: 'kdqkdp' }],
    ['path', { d: 'M6 20v2', key: 'a9bc87' }],
    ['path', { d: 'M8 16V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v12', key: '17n9tx' }],
    ['rect', { x: '4', y: '6', width: '16', height: '10', rx: '2', key: '1097i5' }],
  ],
  'briefcase-medical': [
    ['path', { d: 'M12 11v4', key: 'a6ujw6' }],
    ['path', { d: 'M14 13h-4', key: '1pl8zg' }],
    ['path', { d: 'M16 6V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2', key: '1ksdt3' }],
    ['path', { d: 'M18 6v14', key: '1mu4gy' }],
    ['path', { d: 'M6 6v14', key: '1s15cj' }],
    ['rect', { width: '20', height: '14', x: '2', y: '6', rx: '2', key: 'i6l2r4' }],
  ],
  'briefcase-plus': [
    ['path', { d: 'M13.354 20H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v3.354', key: 'fbm5xu' }],
    ['path', { d: 'M16 11.354V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16', key: 'fpdc03' }],
    ['path', { d: 'M16 17h6', key: '1ook5g' }],
    ['path', { d: 'M19 14v6', key: '1ckrd5' }],
  ],
  briefcase: [
    ['path', { d: 'M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16', key: 'jecpp' }],
    ['rect', { width: '20', height: '14', x: '2', y: '6', rx: '2', key: 'i6l2r4' }],
  ],
  'bring-to-front': [
    ['rect', { x: '8', y: '8', width: '8', height: '8', rx: '2', key: 'yj20xf' }],
    ['path', { d: 'M4 10a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2', key: '1ltk23' }],
    ['path', { d: 'M14 20a2 2 0 0 0 2 2h4a2 2 0 0 0 2-2v-4a2 2 0 0 0-2-2', key: '1q24h9' }],
  ],
  broccoli: [
    ['path', { d: 'M10 13a3 3 0 0 1-2.121-5.121', key: '1oqad0' }],
    [
      'path',
      {
        d: 'M15.606 14.204c-3.5 1.5-5.899 4.503-8.899 7.503A1 1 0 0 1 6 22c-2 0-4-2-4-4a1 1 0 0 1 .293-.707c1.911-1.911 3.823-3.578 5.347-5.441',
        key: 'c93qjr',
      },
    ],
    ['path', { d: 'M16.573 14.737A4 4 0 0 1 14 11', key: '1ymr17' }],
    [
      'path',
      {
        d: 'M7.14 10.907a4 4 0 1 1 2.756-7.43A4 4 0 0 1 16.7 4.48a2 2 0 0 1 2.82 2.82 4 4 0 0 1 1.002 6.805 4 4 0 1 1-7.51 1.59',
        key: 's5n2cy',
      },
    ],
  ],
  'broom-sparkles': [
    ['path', { d: 'M11 2v2', key: '1539x4' }],
    ['path', { d: 'M12 3h-2', key: '1su5n0' }],
    ['path', { d: 'M13.5 10.5 22 2', key: '1yxz6l' }],
    [
      'path',
      {
        d: 'M14.734 13.841a2 2 0 0 0-.314-2.42L12.58 9.58a2 2 0 0 0-2.421-.314l-7.657 4.461A1 1 0 0 0 2.3 15.3l6.403 6.403a1 1 0 0 0 1.571-.204z',
        key: 'd930cm',
      },
    ],
    ['path', { d: 'M20 15v4', key: 'nmhudv' }],
    ['path', { d: 'M22 17h-4', key: '1sj068' }],
    ['path', { d: 'M4 4v4', key: 'a4sqb9' }],
    ['path', { d: 'm5 18 2-2', key: '11qwpn' }],
    ['path', { d: 'M6 6H2', key: '1cli1h' }],
    ['path', { d: 'm7.699 10.7 5.602 5.601', key: '1rehuz' }],
  ],
  broom: [
    ['path', { d: 'M13.5 10.5 22 2', key: '1yxz6l' }],
    [
      'path',
      {
        d: 'M14.734 13.841a2 2 0 0 0-.314-2.42L12.58 9.58a2 2 0 0 0-2.421-.314l-7.657 4.461A1 1 0 0 0 2.3 15.3l6.403 6.403a1 1 0 0 0 1.571-.204z',
        key: 'd930cm',
      },
    ],
    ['path', { d: 'm5 18 2-2', key: '11qwpn' }],
    ['path', { d: 'm7.699 10.7 5.602 5.601', key: '1rehuz' }],
  ],
  'brush-cleaning': [
    ['path', { d: 'm16 22-1-4', key: '1ow2iv' }],
    [
      'path',
      {
        d: 'M19 14a1 1 0 0 0 1-1v-1a2 2 0 0 0-2-2h-3a1 1 0 0 1-1-1V4a2 2 0 0 0-4 0v5a1 1 0 0 1-1 1H6a2 2 0 0 0-2 2v1a1 1 0 0 0 1 1',
        key: '11gii7',
      },
    ],
    ['path', { d: 'M19 14H5l-1.973 6.767A1 1 0 0 0 4 22h16a1 1 0 0 0 .973-1.233z', key: 'bju7h4' }],
    ['path', { d: 'm8 22 1-4', key: 's3unb' }],
  ],
  brush: [
    ['path', { d: 'm11 10 3 3', key: 'fzmg1i' }],
    ['path', { d: 'M6.5 21A3.5 3.5 0 1 0 3 17.5a2.62 2.62 0 0 1-.708 1.792A1 1 0 0 0 3 21z', key: 'p4q2r7' }],
    ['path', { d: 'M9.969 17.031 21.378 5.624a1 1 0 0 0-3.002-3.002L6.967 14.031', key: 'wy6l02' }],
  ],
  bubbles: [
    ['path', { d: 'M7.001 15.085A1.5 1.5 0 0 1 9 16.5', key: 'y44lvh' }],
    ['circle', { cx: '18.5', cy: '8.5', r: '3.5', key: '1wadoa' }],
    ['circle', { cx: '7.5', cy: '16.5', r: '5.5', key: '6mdt3g' }],
    ['circle', { cx: '7.5', cy: '4.5', r: '2.5', key: '637s54' }],
  ],
  'bug-off': [
    ['path', { d: 'M12 20v-8', key: 'i3yub9' }],
    ['path', { d: 'M12.656 7H14a4 4 0 0 1 4 4v1.344', key: 'vvueyn' }],
    ['path', { d: 'M14.12 3.88 16 2', key: 'qol33r' }],
    ['path', { d: 'M17.123 17.123A6 6 0 0 1 6 14v-3a4 4 0 0 1 1.72-3.287', key: '1cu21y' }],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
    ['path', { d: 'M21 5a4 4 0 0 1-3.55 3.97', key: '5cxbf6' }],
    ['path', { d: 'M22 13h-3.344', key: 'qb08am' }],
    ['path', { d: 'M3 21a4 4 0 0 1 3.81-4', key: '1fjd4g' }],
    ['path', { d: 'M3 5a4 4 0 0 0 3.55 3.97', key: '1d7oge' }],
    ['path', { d: 'M6 13H2', key: '82j7cp' }],
    ['path', { d: 'm8 2 1.88 1.88', key: 'fmnt4t' }],
    ['path', { d: 'M9.712 4.06A3 3 0 0 1 15 6v1.13', key: '1bvup6' }],
  ],
  'bug-play': [
    ['path', { d: 'M14.12 3.88 16 2', key: 'qol33r' }],
    ['path', { d: 'M18 11.204V11a4 4 0 0 0-4-4h-4a4 4 0 0 0-4 4v3a6 6 0 0 0 6 6v-9', key: '1kw55w' }],
    ['path', { d: 'M21 5a4 4 0 0 1-3.55 3.97', key: '5cxbf6' }],
    [
      'path',
      {
        d: 'M21.033 17.44a.65.65 0 0 1 0 1.12l-4.065 2.352a.65.65 0 0 1-.968-.56v-4.704a.65.65 0 0 1 .967-.56z',
        key: '621pys',
      },
    ],
    ['path', { d: 'M3 21a4 4 0 0 1 3.81-4', key: '1fjd4g' }],
    ['path', { d: 'M3 5a4 4 0 0 0 3.55 3.97', key: '1d7oge' }],
    ['path', { d: 'M6 13H2', key: '82j7cp' }],
    ['path', { d: 'm8 2 1.88 1.88', key: 'fmnt4t' }],
    ['path', { d: 'M9 7.13V6a3 3 0 0 1 6 0v1.13', key: '1y47lt' }],
  ],
  'bug-stop': [
    ['path', { d: 'M14.12 3.88 16 2', key: 'qol33r' }],
    ['path', { d: 'M18 11a4 4 0 0 0-4-4h-4a4 4 0 0 0-4 4v3a6 6 0 0 0 6 6v-9', key: '19lh2h' }],
    ['path', { d: 'M21 5a4 4 0 0 1-3.55 3.97', key: '5cxbf6' }],
    ['path', { d: 'M3 21a4 4 0 0 1 3.81-4', key: '1fjd4g' }],
    ['path', { d: 'M3 5a4 4 0 0 0 3.55 3.97', key: '1d7oge' }],
    ['path', { d: 'M6 13H2', key: '82j7cp' }],
    ['path', { d: 'm8 2 1.88 1.88', key: 'fmnt4t' }],
    ['path', { d: 'M9 7.13V6a3 3 0 0 1 6 0v1.13', key: '1y47lt' }],
    ['rect', { x: '16', y: '15', width: '6', height: '6', rx: '1', key: '15es1f' }],
  ],
  'bug-x': [
    ['path', { d: 'M12 11v9a6 6 0 0 1-6-6v-3a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v1.537', key: 't24h6y' }],
    ['path', { d: 'M14.12 3.88 16 2', key: 'qol33r' }],
    ['path', { d: 'm16 21 5-5', key: '193jll' }],
    ['path', { d: 'm21 21-5-5', key: 't60xrr' }],
    ['path', { d: 'M21 5a4 4 0 0 1-3.55 3.97', key: '5cxbf6' }],
    ['path', { d: 'M3 21a4 4 0 0 1 3.81-4', key: '1fjd4g' }],
    ['path', { d: 'M3 5a4 4 0 0 0 3.55 3.97', key: '1d7oge' }],
    ['path', { d: 'M6 13H2', key: '82j7cp' }],
    ['path', { d: 'm8 2 1.88 1.88', key: 'fmnt4t' }],
    ['path', { d: 'M9 7.13V6a3 3 0 0 1 6 0v1.13', key: '1y47lt' }],
  ],
  bug: [
    ['path', { d: 'M12 20v-9', key: '1qisl0' }],
    ['path', { d: 'M14 7a4 4 0 0 1 4 4v3a6 6 0 0 1-12 0v-3a4 4 0 0 1 4-4z', key: 'uouzyp' }],
    ['path', { d: 'M14.12 3.88 16 2', key: 'qol33r' }],
    ['path', { d: 'M21 21a4 4 0 0 0-3.81-4', key: '1b0z45' }],
    ['path', { d: 'M21 5a4 4 0 0 1-3.55 3.97', key: '5cxbf6' }],
    ['path', { d: 'M22 13h-4', key: '1jl80f' }],
    ['path', { d: 'M3 21a4 4 0 0 1 3.81-4', key: '1fjd4g' }],
    ['path', { d: 'M3 5a4 4 0 0 0 3.55 3.97', key: '1d7oge' }],
    ['path', { d: 'M6 13H2', key: '82j7cp' }],
    ['path', { d: 'm8 2 1.88 1.88', key: 'fmnt4t' }],
    ['path', { d: 'M9 7.13V6a3 3 0 1 1 6 0v1.13', key: '1vgav8' }],
  ],
  'building-complex-plus': [
    ['path', { d: 'M10 12h4', key: 'a56b0p' }],
    ['path', { d: 'M10 21v-3a2 2 0 0 1 3.05-1.702', key: 'qrh2fm' }],
    ['path', { d: 'M10 8h4', key: '1sr2af' }],
    ['path', { d: 'M16 19h6', key: 'xwg31i' }],
    ['path', { d: 'M18 7h2a2 2 0 0 1 2 2v4.355', key: 'luefrw' }],
    ['path', { d: 'M19 16v6', key: 'tddt3s' }],
    ['path', { d: 'M6 10H4a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h8.535', key: '1b1r4u' }],
    ['path', { d: 'M6 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v7.126', key: '1t8krx' }],
  ],
  'building-complex': [
    ['path', { d: 'M10 12h4', key: 'a56b0p' }],
    ['path', { d: 'M10 8h4', key: '1sr2af' }],
    ['path', { d: 'M14 21v-3a2 2 0 0 0-4 0v3', key: '1rgiei' }],
    ['path', { d: 'M6 10H4a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-2', key: 'secmi2' }],
    ['path', { d: 'M6 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16', key: '16ra0t' }],
  ],
  building: [
    ['path', { d: 'M12 10h.01', key: '1nrarc' }],
    ['path', { d: 'M12 14h.01', key: '1etili' }],
    ['path', { d: 'M12 6h.01', key: '1vi96p' }],
    ['path', { d: 'M16 10h.01', key: '1m94wz' }],
    ['path', { d: 'M16 14h.01', key: '1gbofw' }],
    ['path', { d: 'M16 6h.01', key: '1x0f13' }],
    ['path', { d: 'M8 10h.01', key: '19clt8' }],
    ['path', { d: 'M8 14h.01', key: '6423bh' }],
    ['path', { d: 'M8 6h.01', key: '1dz90k' }],
    ['path', { d: 'M9 22v-3a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v3', key: 'cabbwy' }],
    ['rect', { x: '4', y: '2', width: '16', height: '20', rx: '2', key: '1uxh74' }],
  ],
  'bus-front': [
    ['path', { d: 'M4 6 2 7', key: '1mqr15' }],
    ['path', { d: 'M10 6h4', key: '1itunk' }],
    ['path', { d: 'm22 7-2-1', key: '1umjhc' }],
    ['rect', { width: '16', height: '16', x: '4', y: '3', rx: '2', key: '1wxw4b' }],
    ['path', { d: 'M4 11h16', key: 'mpoxn0' }],
    ['path', { d: 'M8 15h.01', key: 'a7atzg' }],
    ['path', { d: 'M16 15h.01', key: 'rnfrdf' }],
    ['path', { d: 'M6 19v2', key: '1loha6' }],
    ['path', { d: 'M18 21v-2', key: 'sqyl04' }],
  ],
  bus: [
    ['path', { d: 'M8 6v6', key: '18i7km' }],
    ['path', { d: 'M15 6v6', key: '1sg6z9' }],
    ['path', { d: 'M2 12h19.6', key: 'de5uta' }],
    [
      'path',
      {
        d: 'M18 18h3s.5-1.7.8-2.8c.1-.4.2-.8.2-1.2s-.1-.8-.2-1.2l-1.4-5C20.1 6.8 19.1 6 18 6H4a2 2 0 0 0-2 2v10h3',
        key: '1utrpm',
      },
    ],
    ['circle', { cx: '7', cy: '18', r: '2', key: '19iecd' }],
    ['path', { d: 'M9 18h5', key: 'lrx6i' }],
    ['circle', { cx: '16', cy: '18', r: '2', key: '1v4tcr' }],
  ],
  'cable-car': [
    ['path', { d: 'M10 3h.01', key: 'lbucoy' }],
    ['path', { d: 'M14 2h.01', key: '1k8aa1' }],
    ['path', { d: 'm2 9 20-5', key: '1kz0j5' }],
    ['path', { d: 'M12 12V6.5', key: '1vbrij' }],
    ['rect', { width: '16', height: '10', x: '4', y: '12', rx: '3', key: 'if91er' }],
    ['path', { d: 'M9 12v5', key: '3anwtq' }],
    ['path', { d: 'M15 12v5', key: '5xh3zn' }],
    ['path', { d: 'M4 17h16', key: 'g4d7ey' }],
  ],
  cable: [
    ['path', { d: 'M17 19a1 1 0 0 1-1-1v-2a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2a1 1 0 0 1-1 1z', key: 'trhst0' }],
    ['path', { d: 'M17 21v-2', key: 'ds4u3f' }],
    ['path', { d: 'M19 14V6.5a1 1 0 0 0-7 0v11a1 1 0 0 1-7 0V10', key: '1mo9zo' }],
    ['path', { d: 'M21 21v-2', key: 'eo0ou' }],
    ['path', { d: 'M3 5V3', key: '1k5hjh' }],
    ['path', { d: 'M4 10a2 2 0 0 1-2-2V6a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2a2 2 0 0 1-2 2z', key: '1dd30t' }],
    ['path', { d: 'M7 5V3', key: '1t1388' }],
  ],
  'cake-slice': [
    ['path', { d: 'M16 13H3', key: '1wpj08' }],
    ['path', { d: 'M16 17H3', key: '3lvfcd' }],
    [
      'path',
      {
        d: 'm7.2 7.9-3.388 2.5A2 2 0 0 0 3 12.01V20a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1v-8.654c0-2-2.44-6.026-6.44-8.026a1 1 0 0 0-1.082.057L10.4 5.6',
        key: '1gmhf7',
      },
    ],
    ['circle', { cx: '9', cy: '7', r: '2', key: '1305pl' }],
  ],
  cake: [
    ['path', { d: 'M20 21v-8a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8', key: '1w3rig' }],
    ['path', { d: 'M4 16s.5-1 2-1 2.5 2 4 2 2.5-2 4-2 2.5 2 4 2 2-1 2-1', key: 'n2jgmb' }],
    ['path', { d: 'M2 21h20', key: '1nyx9w' }],
    ['path', { d: 'M7 8v3', key: '1qtyvj' }],
    ['path', { d: 'M12 8v3', key: 'hwp4zt' }],
    ['path', { d: 'M17 8v3', key: '1i6e5u' }],
    ['path', { d: 'M7 4h.01', key: '1bh4kh' }],
    ['path', { d: 'M12 4h.01', key: '1ujb9j' }],
    ['path', { d: 'M17 4h.01', key: '1upcoc' }],
  ],
  calculator: [
    ['rect', { width: '16', height: '20', x: '4', y: '2', rx: '2', key: '1nb95v' }],
    ['line', { x1: '8', x2: '16', y1: '6', y2: '6', key: 'x4nwl0' }],
    ['line', { x1: '16', x2: '16', y1: '14', y2: '18', key: 'wjye3r' }],
    ['path', { d: 'M16 10h.01', key: '1m94wz' }],
    ['path', { d: 'M12 10h.01', key: '1nrarc' }],
    ['path', { d: 'M8 10h.01', key: '19clt8' }],
    ['path', { d: 'M12 14h.01', key: '1etili' }],
    ['path', { d: 'M8 14h.01', key: '6423bh' }],
    ['path', { d: 'M12 18h.01', key: 'mhygvu' }],
    ['path', { d: 'M8 18h.01', key: 'lrp35t' }],
  ],
  'calendar-1': [
    ['path', { d: 'M11 13h1v4', key: '10p4bv' }],
    ['path', { d: 'M16 2v3', key: 'otl347' }],
    ['path', { d: 'M3 9h18', key: '1pudct' }],
    ['path', { d: 'M8 2v3', key: '1ioesn' }],
    ['rect', { x: '3', y: '3', width: '18', height: '18', rx: '2', key: 'h1oib' }],
  ],
  'calendar-arrow-down': [
    ['path', { d: 'm15 18 3 3v-6', key: '13oftl' }],
    ['path', { d: 'M16 2v3', key: 'otl347' }],
    ['path', { d: 'm18 21 3-3', key: '1ecrzb' }],
    ['path', { d: 'M21 12.343V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h7.37', key: '1c90d6' }],
    ['path', { d: 'M3 9h18', key: '1pudct' }],
    ['path', { d: 'M8 2v3', key: '1ioesn' }],
  ],
  'calendar-arrow-left': [
    ['path', { d: 'M16 2v3', key: 'otl347' }],
    ['path', { d: 'M21 9H3', key: '1338ky' }],
    ['path', { d: 'M3 12.34V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-7.35', key: '1dpa9i' }],
    ['path', { d: 'M3 18h6', key: 'sbs6yb' }],
    ['path', { d: 'm6 21-3-3 3-3', key: 'hun6sv' }],
    ['path', { d: 'M8 2v3', key: '1ioesn' }],
  ],
  'calendar-arrow-right': [
    ['path', { d: 'M16 2v3', key: 'otl347' }],
    ['path', { d: 'm18 21 3-3h-6', key: 'g53kbn' }],
    ['path', { d: 'M21 12.34V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h7.35', key: 'ir28oo' }],
    ['path', { d: 'm21 18-3-3', key: '1l7y10' }],
    ['path', { d: 'M3 9h18', key: '1pudct' }],
    ['path', { d: 'M8 2v3', key: '1ioesn' }],
  ],
  'calendar-arrow-up': [
    ['path', { d: 'm15 18 3-3 3 3', key: '1jycho' }],
    ['path', { d: 'M16 2v3', key: 'otl347' }],
    ['path', { d: 'M18 21v-6', key: '19ny4e' }],
    ['path', { d: 'M21 12.343V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h7', key: '1vno1c' }],
    ['path', { d: 'M3 9h18', key: '1pudct' }],
    ['path', { d: 'M8 2v3', key: '1ioesn' }],
  ],
  'calendar-check-2': [
    ['path', { d: 'M19 3H5', key: '1236rx' }],
    ['path', { d: 'M21 13V5', key: '1iowmf' }],
    ['path', { d: 'M21 5a2 2 0 0 0-2-2', key: '1av13w' }],
    ['path', { d: 'M3 19a2 2 0 0 0 2 2', key: '1u0d2l' }],
    ['path', { d: 'M3 5v14', key: '1nt18q' }],
    ['path', { d: 'M5 3a2 2 0 0 0-2 2', key: 'y57alp' }],
    ['path', { d: 'm16 19 2 2 4-4', key: '1b14m6' }],
    ['path', { d: 'M16 2v3', key: 'otl347' }],
    ['path', { d: 'M3 9h18', key: '1pudct' }],
    ['path', { d: 'M5 21h7.5', key: 'p77tc5' }],
    ['path', { d: 'M8 2v3', key: '1ioesn' }],
  ],
  'calendar-check': [
    ['path', { d: 'M8 2v3', key: '1ioesn' }],
    ['path', { d: 'M16 2v3', key: 'otl347' }],
    ['rect', { x: '3', y: '3', width: '18', height: '18', rx: '2', key: 'h1oib' }],
    ['path', { d: 'M3 9h18', key: '1pudct' }],
    ['path', { d: 'm9 15 2 2 4-4', key: '1grp1n' }],
  ],
  'calendar-chevrons-left': [
    ['path', { d: 'm11 21-3-3 3-3', key: '62wrx5' }],
    ['path', { d: 'M16 2v3', key: 'otl347' }],
    ['path', { d: 'M21 9H3', key: '1338ky' }],
    ['path', { d: 'M3 11.5V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4', key: '1b8d6b' }],
    ['path', { d: 'm5 21-3-3 3-3', key: '6iupho' }],
    ['path', { d: 'M8 2v3', key: '1ioesn' }],
  ],
  'calendar-chevrons-right': [
    ['path', { d: 'm13 21 3-3-3-3', key: '1c4snd' }],
    ['path', { d: 'M16 2v3', key: 'otl347' }],
    ['path', { d: 'm19 21 3-3-3-3', key: '1ci517' }],
    ['path', { d: 'M21 11.5V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h4', key: 'qxky1u' }],
    ['path', { d: 'M3 9h18', key: '1pudct' }],
    ['path', { d: 'M8 2v3', key: '1ioesn' }],
  ],
  'calendar-clock': [
    ['path', { d: 'M16 2v3', key: 'otl347' }],
    ['path', { d: 'M17 15.5v1.7l1 .625', key: '100ewj' }],
    ['path', { d: 'M21 8.936V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h3.935', key: 'bb81qd' }],
    ['path', { d: 'M3 9h9.873', key: '7y8bi6' }],
    ['path', { d: 'M8 2v3', key: '1ioesn' }],
    ['circle', { cx: '17', cy: '17', r: '5', key: '1op1d2' }],
  ],
  'calendar-cog': [
    ['path', { d: 'm15.228 16.852-.923-.383', key: 'npixar' }],
    ['path', { d: 'm15.228 19.148-.923.383', key: '51cr3n' }],
    ['path', { d: 'M16 2v3', key: 'otl347' }],
    ['path', { d: 'm16.47 14.305.382.923', key: 'obybxd' }],
    ['path', { d: 'm16.852 20.772-.383.924', key: 'dpfhf9' }],
    ['path', { d: 'm19.148 15.228.383-.923', key: '1reyyz' }],
    ['path', { d: 'm19.53 21.696-.382-.924', key: '1goivc' }],
    ['path', { d: 'm20.773 16.852.924-.383', key: 'ybmb4k' }],
    ['path', { d: 'm20.773 19.148.924.383', key: '1c2d3p' }],
    ['path', { d: 'M21 10.5V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h5.5', key: 'vxl2s9' }],
    ['path', { d: 'M3 9h18', key: '1pudct' }],
    ['path', { d: 'M8 2v3', key: '1ioesn' }],
    ['circle', { cx: '18', cy: '18', r: '3', key: '1xkwt0' }],
  ],
  'calendar-days': [
    ['path', { d: 'M8 2v3', key: '1ioesn' }],
    ['path', { d: 'M16 2v3', key: 'otl347' }],
    ['rect', { x: '3', y: '3', width: '18', height: '18', rx: '2', key: 'h1oib' }],
    ['path', { d: 'M3 9h18', key: '1pudct' }],
    ['path', { d: 'M8 13h.01', key: '1sbv64' }],
    ['path', { d: 'M12 13h.01', key: 'y0uutt' }],
    ['path', { d: 'M16 13h.01', key: 'wip0gl' }],
    ['path', { d: 'M8 17h.01', key: 'p3bg7i' }],
    ['path', { d: 'M12 17h.01', key: 'p32p05' }],
    ['path', { d: 'M16 17h.01', key: 'ql8jdd' }],
  ],
  'calendar-fold': [
    ['path', { d: 'M16 2v3', key: 'otl347' }],
    [
      'path',
      {
        d: 'M21 15V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10v-5a1 1 0 0 1 1-1za2.4 2.4 0 0 1-.706 1.706l-3.588 3.588A2.4 2.4 0 0 1 15 21',
        key: '12wtot',
      },
    ],
    ['path', { d: 'M3 9h18', key: '1pudct' }],
    ['path', { d: 'M8 2v3', key: '1ioesn' }],
  ],
  'calendar-heart': [
    ['path', { d: 'M12.127 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v5.125', key: '1yhfq4' }],
    [
      'path',
      {
        d: 'M14.62 17.8A2.25 2.25 0 1 1 18 14.836a2.25 2.25 0 1 1 3.38 2.966l-2.626 2.856a.998.998 0 0 1-1.507 0z',
        key: '7knfva',
      },
    ],
    ['path', { d: 'M16 2v3', key: 'otl347' }],
    ['path', { d: 'M3 9h18', key: '1pudct' }],
    ['path', { d: 'M8 2v3', key: '1ioesn' }],
  ],
  'calendar-minus-2': [
    ['path', { d: 'M8 2v3', key: '1ioesn' }],
    ['path', { d: 'M16 2v3', key: 'otl347' }],
    ['rect', { x: '3', y: '3', width: '18', height: '18', rx: '2', key: 'h1oib' }],
    ['path', { d: 'M3 9h18', key: '1pudct' }],
    ['path', { d: 'M10 15h4', key: '192ueg' }],
  ],
  'calendar-minus': [
    ['path', { d: 'M16 18h6', key: '987eiv' }],
    ['path', { d: 'M16 2v3', key: 'otl347' }],
    ['path', { d: 'M21 14V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h8.3', key: '9uvzsd' }],
    ['path', { d: 'M3 9h18', key: '1pudct' }],
    ['path', { d: 'M8 2v3', key: '1ioesn' }],
  ],
  'calendar-off': [
    ['path', { d: 'M16 2v3', key: 'otl347' }],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
    ['path', { d: 'M21 9h-5.5', key: '1g344v' }],
    ['path', { d: 'M3 9h6', key: '1q2djq' }],
    ['path', { d: 'M3.586 3.586A2 2 0 0 0 3 5v14a2 2 0 0 0 2 2h14a2 2 0 0 0 1.414-.586', key: '12nghy' }],
    ['path', { d: 'M8.656 3H19a2 2 0 0 1 2 2v10.344', key: '1z0jis' }],
  ],
  'calendar-plus-2': [
    ['path', { d: 'M8 2v3', key: '1ioesn' }],
    ['path', { d: 'M16 2v3', key: 'otl347' }],
    ['rect', { x: '3', y: '3', width: '18', height: '18', rx: '2', key: 'h1oib' }],
    ['path', { d: 'M3 9h18', key: '1pudct' }],
    ['path', { d: 'M10 15h4', key: '192ueg' }],
    ['path', { d: 'M12 13v4', key: '1il4po' }],
  ],
  'calendar-plus': [
    ['path', { d: 'M16 18h6', key: '987eiv' }],
    ['path', { d: 'M16 2v3', key: 'otl347' }],
    ['path', { d: 'M19 15v6', key: '10aioa' }],
    ['path', { d: 'M21 11.5V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h8.3', key: '19px6g' }],
    ['path', { d: 'M3 9h18', key: '1pudct' }],
    ['path', { d: 'M8 2v3', key: '1ioesn' }],
  ],
  'calendar-range': [
    ['rect', { x: '3', y: '3', width: '18', height: '18', rx: '2', key: 'h1oib' }],
    ['path', { d: 'M16 2v3', key: 'otl347' }],
    ['path', { d: 'M3 9h18', key: '1pudct' }],
    ['path', { d: 'M8 2v3', key: '1ioesn' }],
    ['path', { d: 'M17 13h-6', key: '1qbiup' }],
    ['path', { d: 'M13 17H7', key: '1x38vv' }],
    ['path', { d: 'M7 13h.01', key: '1vezk1' }],
    ['path', { d: 'M17 17h.01', key: '1sd3ek' }],
  ],
  'calendar-rss': [
    ['path', { d: 'M13 13a8 8 0 0 1 8 8', key: 'ioy1vr' }],
    ['path', { d: 'M13 17a4 4 0 0 1 4 4', key: 'd0g8zn' }],
    ['path', { d: 'M13 21h.01', key: 'zinv5' }],
    ['path', { d: 'M16 2v3', key: 'otl347' }],
    ['path', { d: 'M21 12.05V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h4', key: 'dr7x75' }],
    ['path', { d: 'M3 9h18', key: '1pudct' }],
    ['path', { d: 'M8 2v3', key: '1ioesn' }],
  ],
  'calendar-search': [
    ['path', { d: 'M16 2v3', key: 'otl347' }],
    ['path', { d: 'M21 10.69V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h7.25', key: '10t1lg' }],
    ['path', { d: 'm22 21-1.875-1.875', key: '1dzjql' }],
    ['path', { d: 'M3 9h18', key: '1pudct' }],
    ['path', { d: 'M8 2v3', key: '1ioesn' }],
    ['circle', { cx: '18', cy: '17', r: '3', key: '1hty4x' }],
  ],
  'calendar-sync': [
    ['path', { d: 'M11 10v4h4', key: '172dkj' }],
    ['path', { d: 'm11 14 1.535-1.605a5 5 0 0 1 8 1.5', key: 'vu0qm5' }],
    ['path', { d: 'M16 2v3', key: 'otl347' }],
    ['path', { d: 'm21 18-1.535 1.605a5 5 0 0 1-8-1.5', key: '1qgeyt' }],
    ['path', { d: 'M21 22v-4h-4', key: 'hrummi' }],
    ['path', { d: 'M21 8.517V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h3.517', key: '16ngpt' }],
    ['path', { d: 'M3 9h4', key: 'rnfnj5' }],
    ['path', { d: 'M8 2v3', key: '1ioesn' }],
  ],
  'calendar-x-2': [
    ['path', { d: 'M16 2v3', key: 'otl347' }],
    ['path', { d: 'm17 16 5 5', key: '1a37d9' }],
    ['path', { d: 'm17 21 5-5', key: '1b797a' }],
    ['path', { d: 'M21 12V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h8', key: '5gv77a' }],
    ['path', { d: 'M3 9h18', key: '1pudct' }],
    ['path', { d: 'M8 2v3', key: '1ioesn' }],
  ],
  'calendar-x': [
    ['path', { d: 'M8 2v3', key: '1ioesn' }],
    ['path', { d: 'M16 2v3', key: 'otl347' }],
    ['rect', { x: '3', y: '3', width: '18', height: '18', rx: '2', key: 'h1oib' }],
    ['path', { d: 'M3 9h18', key: '1pudct' }],
    ['path', { d: 'm14 13-4 4', key: '1gib57' }],
    ['path', { d: 'm10 13 4 4', key: '153uiq' }],
  ],
  calendar: [
    ['path', { d: 'M8 2v3', key: '1ioesn' }],
    ['path', { d: 'M16 2v3', key: 'otl347' }],
    ['rect', { x: '3', y: '3', width: '18', height: '18', rx: '2', key: 'h1oib' }],
    ['path', { d: 'M3 9h18', key: '1pudct' }],
  ],
  calendars: [
    ['path', { d: 'M12 2v2', key: 'tus03m' }],
    ['path', { d: 'M15.726 21.01A2 2 0 0 1 14 22H4a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2', key: 'j6srht' }],
    ['path', { d: 'M18 2v2', key: '1kh14s' }],
    ['path', { d: 'M2 13h2', key: '13gyu8' }],
    ['path', { d: 'M8 8h14', key: '12jxz2' }],
    ['rect', { x: '8', y: '3', width: '14', height: '14', rx: '2', key: 'nsru6w' }],
  ],
  'camcorder-off': [
    ['path', { d: 'M10 10a2 2 0 1 1-2-2', key: 'oygt1i' }],
    ['path', { d: 'M10.002 4.344A6 6 0 0 1 13.659 8H20a2 2 0 0 1 2 2v4a2 2 0 0 1-.767 1.575', key: 'ne5mso' }],
    ['path', { d: 'M12 14.472V18a2 2 0 0 1-2 2H5.914a2 2 0 0 1-2-2v-3.606', key: 'nuhxh' }],
    ['path', { d: 'M12 16h4', key: 'n85exb' }],
    ['path', { d: 'M13.123 13.123a6 6 0 1 1-8.246-8.246', key: '156fjz' }],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
  ],
  camcorder: [
    ['path', { d: 'M12 14.472V18a2 2 0 0 1-2 2H5.914a2 2 0 0 1-2-2v-3.606', key: 'nuhxh' }],
    ['path', { d: 'M12 16h8a2 2 0 0 0 2-2v-4a2 2 0 0 0-2-2h-6.341', key: '1jwoit' }],
    ['circle', { cx: '8', cy: '10', r: '2', key: '1xl4ub' }],
    ['circle', { cx: '8', cy: '10', r: '6', key: 'x2g0e5' }],
  ],
  'camera-off': [
    ['path', { d: 'M14.564 14.558a3 3 0 1 1-4.122-4.121', key: '1rnrzw' }],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
    ['path', { d: 'M20 20H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h1.997a2 2 0 0 0 .819-.175', key: '1x3arw' }],
    [
      'path',
      {
        d: 'M9.695 4.024A2 2 0 0 1 10.004 4h3.993a2 2 0 0 1 1.76 1.05l.486.9A2 2 0 0 0 18.003 7H20a2 2 0 0 1 2 2v7.344',
        key: '1i84u0',
      },
    ],
  ],
  camera: [
    [
      'path',
      {
        d: 'M13.997 4a2 2 0 0 1 1.76 1.05l.486.9A2 2 0 0 0 18.003 7H20a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h1.997a2 2 0 0 0 1.759-1.048l.489-.904A2 2 0 0 1 10.004 4z',
        key: '18u6gg',
      },
    ],
    ['circle', { cx: '12', cy: '13', r: '3', key: '1vg3eu' }],
  ],
  'can-soda': [
    ['path', { d: 'm17 22 1.664-2.496a2 2 0 0 0 .336-1.11V5.606a2 2 0 0 0-.336-1.11L17 2', key: 'kde6l4' }],
    ['path', { d: 'M18 22H6', key: 'mg6kv4' }],
    ['path', { d: 'M18 2H6', key: '10w3qr' }],
    ['path', { d: 'M5 17h14', key: '74xsq1' }],
    ['path', { d: 'M5 7h14', key: '1ic0q6' }],
    ['path', { d: 'm7 22-1.664-2.496A2 2 0 0 1 5 18.394V5.606a2 2 0 0 1 .336-1.11L7 2', key: 'r2ldz2' }],
  ],
  can: [
    ['path', { d: 'M21 10.5a9 2.5 0 0 1-18 0v8a9 2.5 0 0 0 18 0z', key: '5fnp9y' }],
    ['path', { d: 'M21 10.5A9 2.5 25.32 0 0 4.59 3.47 9 2.5 25.32 0 0 21 10.5', key: '1450vt' }],
    ['path', { d: 'M3 10.5a9 2.5 0 0 1 6.527-2.405', key: '1jn98t' }],
    ['path', { d: 'M9 16.858a31 31 0 0 0 6 0', key: '5fzpb9' }],
  ],
  'candy-cane': [
    ['path', { d: 'm10.8 5 2.111 4.223', key: '11kb8w' }],
    ['path', { d: 'M17.75 7 15 2.1', key: '12x7e8' }],
    ['path', { d: 'm4.874 14.647 2.12 4.24', key: 'ccpt4b' }],
    [
      'path',
      { d: 'M5.7 21a2 2 0 0 1-3.5-2l8.6-14a6 6 0 0 1 10.4 6 2 2 0 1 1-3.464-2 2 2 0 1 0-3.464-2z', key: 'u5e8z4' },
    ],
    ['path', { d: 'm7.906 9.712 2.005 4.411', key: '1k0qph' }],
  ],
  'candy-off': [
    ['path', { d: 'M10 10v7.9', key: 'm8g9tt' }],
    ['path', { d: 'M11.802 6.145a5 5 0 0 1 6.053 6.053', key: 'dn87i3' }],
    ['path', { d: 'M14 6.1v2.243', key: '1kzysn' }],
    ['path', { d: 'm15.5 15.571-.964.964a5 5 0 0 1-7.071 0 5 5 0 0 1 0-7.07l.964-.965', key: '3sxy18' }],
    [
      'path',
      {
        d: 'M16 7V3a1 1 0 0 1 1.707-.707 2.5 2.5 0 0 0 2.152.717 1 1 0 0 1 1.131 1.131 2.5 2.5 0 0 0 .717 2.152A1 1 0 0 1 21 8h-4',
        key: 'gpb6xx',
      },
    ],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
    [
      'path',
      {
        d: 'M8 17v4a1 1 0 0 1-1.707.707 2.5 2.5 0 0 0-2.152-.717 1 1 0 0 1-1.131-1.131 2.5 2.5 0 0 0-.717-2.152A1 1 0 0 1 3 16h4',
        key: 'qexcha',
      },
    ],
  ],
  candy: [
    ['path', { d: 'M10 7v10.9', key: '1gynux' }],
    ['path', { d: 'M14 6.1V17', key: '116kdf' }],
    [
      'path',
      {
        d: 'M16 7V3a1 1 0 0 1 1.707-.707 2.5 2.5 0 0 0 2.152.717 1 1 0 0 1 1.131 1.131 2.5 2.5 0 0 0 .717 2.152A1 1 0 0 1 21 8h-4',
        key: 'gpb6xx',
      },
    ],
    [
      'path',
      {
        d: 'M16.536 7.465a5 5 0 0 0-7.072 0l-2 2a5 5 0 0 0 0 7.07 5 5 0 0 0 7.072 0l2-2a5 5 0 0 0 0-7.07',
        key: '1tsln4',
      },
    ],
    [
      'path',
      {
        d: 'M8 17v4a1 1 0 0 1-1.707.707 2.5 2.5 0 0 0-2.152-.717 1 1 0 0 1-1.131-1.131 2.5 2.5 0 0 0-.717-2.152A1 1 0 0 1 3 16h4',
        key: 'qexcha',
      },
    ],
  ],
  'cannabis-off': [
    ['path', { d: 'M12 22v-4c1.5 1.5 3.5 3 6 3 0-1.5-.5-3.5-2-5', key: '1bqfb7' }],
    ['path', { d: 'M13.988 8.327C13.902 6.054 13.365 3.82 12 2a9.3 9.3 0 0 0-1.445 2.9', key: '1p520n' }],
    ['path', { d: 'M17.375 11.725C18.882 10.53 21 7.841 21 6c-2.324 0-5.08 1.296-6.662 2.684', key: 'q2itvb' }],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
    ['path', { d: 'M21.024 15.378A15 15 0 0 0 22 15c-.426-1.279-2.67-2.557-4.25-2.907', key: 'j9amvs' }],
    [
      'path',
      {
        d: 'M6.995 6.992C5.714 6.4 4.29 6 3 6c0 2 2.5 5 4 6-1.5 0-4.5 1.5-5 3 3.5 1.5 6 1 6 1-1.5 1.5-2 3.5-2 5 2.5 0 4.5-1.5 6-3',
        key: '8gmd5g',
      },
    ],
  ],
  cannabis: [
    ['path', { d: 'M12 22v-4', key: '1utk9m' }],
    [
      'path',
      {
        d: 'M7 12c-1.5 0-4.5 1.5-5 3 3.5 1.5 6 1 6 1-1.5 1.5-2 3.5-2 5 2.5 0 4.5-1.5 6-3 1.5 1.5 3.5 3 6 3 0-1.5-.5-3.5-2-5 0 0 2.5.5 6-1-.5-1.5-3.5-3-5-3 1.5-1 4-4 4-6-2.5 0-5.5 1.5-7 3 0-2.5-.5-5-2-7-1.5 2-2 4.5-2 7-1.5-1.5-4.5-3-7-3 0 2 2.5 5 4 6',
        key: '1mezod',
      },
    ],
  ],
  cap: [
    ['path', { d: 'M11.04 4.017a12 12 0 0 0-2.631 11.101', key: '1sdwlj' }],
    [
      'path',
      {
        d: 'M5 16c3.298 0 6-3 10-3a8 8 0 0 1 6.81 3.799 1.33 1.33 0 0 1 .19.701.5.5 0 0 1-.5.5c-.732.001-2.04-1.004-3.5-1-3.005.008-5.197 2.982-8 3-2.761 0-5-1.79-5-4-1.5 0-2.543-.664-2.713-1.3A8.5 8.5 0 1 1 19 12.5a8.6 8.6 0 0 1-.131 1.496',
        key: 'nwm38w',
      },
    ],
  ],
  'captions-off': [
    ['path', { d: 'M10.5 5H19a2 2 0 0 1 2 2v8.5', key: 'jqtk4d' }],
    ['path', { d: 'M17 11h-.5', key: '1961ue' }],
    ['path', { d: 'M19 19H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2', key: '1keqsi' }],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
    ['path', { d: 'M7 11h4', key: '1o1z6v' }],
    ['path', { d: 'M7 15h2.5', key: '1ina1g' }],
  ],
  captions: [
    ['rect', { width: '18', height: '14', x: '3', y: '5', rx: '2', ry: '2', key: '12ruh7' }],
    ['path', { d: 'M7 15h4m4 0h2M7 11h2m4 0h4', key: 'to4pha' }],
  ],
  'car-battery': [
    ['path', { d: 'M14 13h4', key: 'xb9564' }],
    ['path', { d: 'M16 15v-4', key: 'rpmtp7' }],
    ['path', { d: 'M18 5v2', key: 'n2sebz' }],
    ['path', { d: 'M6 13h4', key: 'vm80m7' }],
    ['path', { d: 'M6 5v2', key: 'h3tt00' }],
    ['rect', { x: '2', y: '7', width: '20', height: '12', rx: '2', key: 'uzf593' }],
  ],
  'car-front': [
    ['path', { d: 'm21 8-2 2-1.5-3.7A2 2 0 0 0 15.646 5H8.4a2 2 0 0 0-1.903 1.257L5 10 3 8', key: '1imjwt' }],
    ['path', { d: 'M7 14h.01', key: '1qa3f1' }],
    ['path', { d: 'M17 14h.01', key: '7oqj8z' }],
    ['rect', { width: '18', height: '8', x: '3', y: '10', rx: '2', key: 'a7itu8' }],
    ['path', { d: 'M5 18v2', key: 'ppbyun' }],
    ['path', { d: 'M19 18v2', key: 'gy7782' }],
  ],
  'car-taxi-front': [
    ['path', { d: 'M10 2h4', key: 'n1abiw' }],
    ['path', { d: 'm21 8-2 2-1.5-3.7A2 2 0 0 0 15.646 5H8.4a2 2 0 0 0-1.903 1.257L5 10 3 8', key: '1imjwt' }],
    ['path', { d: 'M7 14h.01', key: '1qa3f1' }],
    ['path', { d: 'M17 14h.01', key: '7oqj8z' }],
    ['rect', { width: '18', height: '8', x: '3', y: '10', rx: '2', key: 'a7itu8' }],
    ['path', { d: 'M5 18v2', key: 'ppbyun' }],
    ['path', { d: 'M19 18v2', key: 'gy7782' }],
  ],
  car: [
    [
      'path',
      {
        d: 'M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2',
        key: '5owen',
      },
    ],
    ['circle', { cx: '7', cy: '17', r: '2', key: 'u2ysq9' }],
    ['path', { d: 'M9 17h6', key: 'r8uit2' }],
    ['circle', { cx: '17', cy: '17', r: '2', key: 'axvx0g' }],
  ],
  caravan: [
    ['path', { d: 'M18 19V9a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v8a2 2 0 0 0 2 2h2', key: '19jm3t' }],
    ['path', { d: 'M2 9h3a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1H2', key: '13hakp' }],
    ['path', { d: 'M22 17v1a1 1 0 0 1-1 1H10v-9a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v9', key: '1crci8' }],
    ['circle', { cx: '8', cy: '19', r: '2', key: 't8fc5s' }],
  ],
  'card-sim': [
    ['path', { d: 'M12 14v4', key: '1thi36' }],
    [
      'path',
      {
        d: 'M14.172 2a2 2 0 0 1 1.414.586l3.828 3.828A2 2 0 0 1 20 7.828V20a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z',
        key: '1o66bk',
      },
    ],
    ['path', { d: 'M8 14h8', key: '1fgep2' }],
    ['rect', { x: '8', y: '10', width: '8', height: '8', rx: '2', key: '15l861' }],
  ],
  'carets-from-axis-dashed-horizontal': [
    ['path', { d: 'M10 12H8', key: 's88cx1' }],
    ['path', { d: 'M16 12h-2', key: '10asgb' }],
    ['path', { d: 'M22 12h-2', key: '14jgyd' }],
    ['path', { d: 'M4 12H2', key: 'rhcxmi' }],
    [
      'path',
      { d: 'M7.298 17.712A1 1 0 0 1 8 16h8a1 1 0 0 1 .703 1.712l-3.991 3.99a1 1 0 0 1-1.424.001z', key: 'jd07ay' },
    ],
    [
      'path',
      { d: 'M7.298 6.288A1 1 0 0 0 8 8h8a1 1 0 0 0 .703-1.712l-3.991-3.99a1 1 0 0 0-1.424-.001z', key: '1pue1r' },
    ],
  ],
  'carets-from-axis-dashed-vertical': [
    ['path', { d: 'M12 14v2', key: '8jcxud' }],
    ['path', { d: 'M12 20v2', key: '1lh1kg' }],
    ['path', { d: 'M12 2v2', key: 'tus03m' }],
    ['path', { d: 'M12 8v2', key: '1woqiv' }],
    [
      'path',
      {
        d: 'M17.712 16.703A1 1 0 0 1 15.999 16V8a1 1 0 0 1 1.713-.703l3.99 3.991a1 1 0 0 1 .001 1.424z',
        key: '1c2cc1',
      },
    ],
    [
      'path',
      { d: 'M6.288 16.703A1 1 0 0 0 8.001 16V8a1 1 0 0 0-1.713-.703l-3.99 3.991a1 1 0 0 0-.001 1.424z', key: 'cnfq9m' },
    ],
  ],
  'carets-from-axis-horizontal': [
    [
      'path',
      { d: 'M16.703 6.288A1 1 0 0 1 16 8H8a1 1 0 0 1-.703-1.712l3.991-3.99a1 1 0 0 1 1.425-.001z', key: '9axr6i' },
    ],
    ['path', { d: 'M22 12H2', key: 'v4uh5a' }],
    [
      'path',
      { d: 'M7.298 17.712A1 1 0 0 1 8 16h8a1 1 0 0 1 .703 1.712l-3.991 3.99a1 1 0 0 1-1.424.001z', key: 'jd07ay' },
    ],
  ],
  'carets-from-axis-vertical': [
    ['path', { d: 'M12 2v20', key: 't6zp3m' }],
    [
      'path',
      {
        d: 'M17.712 16.703A1 1 0 0 1 15.999 16V8a1 1 0 0 1 1.713-.703l3.99 3.991a1 1 0 0 1 .001 1.424z',
        key: '1c2cc1',
      },
    ],
    [
      'path',
      { d: 'M6.288 16.703A1 1 0 0 0 8.001 16V8a1 1 0 0 0-1.713-.703l-3.99 3.991a1 1 0 0 0-.001 1.424z', key: 'cnfq9m' },
    ],
  ],
  'carets-to-axis-dashed-horizontal': [
    ['path', { d: 'M10 12H8', key: 's88cx1' }],
    ['path', { d: 'M16 12h-2', key: '10asgb' }],
    ['path', { d: 'M22 12h-2', key: '14jgyd' }],
    ['path', { d: 'M4 12H2', key: 'rhcxmi' }],
    [
      'path',
      { d: 'M7.298 20.288A1 1 0 0 0 8 22h8a1 1 0 0 0 .703-1.712l-3.991-3.99a1 1 0 0 0-1.424-.001z', key: '8e5jlf' },
    ],
    [
      'path',
      { d: 'M7.298 3.712A1 1 0 0 1 8 2h8a1 1 0 0 1 .703 1.712l-3.991 3.99a1 1 0 0 1-1.424.001z', key: '13b1h1' },
    ],
  ],
  'carets-to-axis-dashed-vertical': [
    ['path', { d: 'M12 14v2', key: '8jcxud' }],
    ['path', { d: 'M12 20v2', key: '1lh1kg' }],
    ['path', { d: 'M12 2v2', key: 'tus03m' }],
    ['path', { d: 'M12 8v2', key: '1woqiv' }],
    [
      'path',
      { d: 'M20.288 16.703A1 1 0 0 0 22 16V8a1 1 0 0 0-1.712-.703l-3.99 3.991a1 1 0 0 0-.001 1.424z', key: 'yp0klk' },
    ],
    [
      'path',
      { d: 'M3.712 16.703A1 1 0 0 1 2 16V8a1 1 0 0 1 1.712-.703l3.99 3.991a1 1 0 0 1 .001 1.424z', key: '1pfpix' },
    ],
  ],
  'carets-to-axis-horizontal': [
    ['path', { d: 'M22 12H2', key: 'v4uh5a' }],
    [
      'path',
      { d: 'M7.298 20.288A1 1 0 0 0 8 22h8a1 1 0 0 0 .703-1.712l-3.991-3.99a1 1 0 0 0-1.424-.001z', key: '8e5jlf' },
    ],
    [
      'path',
      { d: 'M7.298 3.712A1 1 0 0 1 8 2h8a1 1 0 0 1 .703 1.712l-3.991 3.99a1 1 0 0 1-1.424.001z', key: '13b1h1' },
    ],
  ],
  'carets-to-axis-vertical': [
    ['path', { d: 'M12 2v20', key: 't6zp3m' }],
    [
      'path',
      { d: 'M20.288 16.703A1 1 0 0 0 22 16V8a1 1 0 0 0-1.712-.703l-3.99 3.991a1 1 0 0 0-.001 1.424z', key: 'yp0klk' },
    ],
    [
      'path',
      { d: 'M3.712 16.703A1 1 0 0 1 2 16V8a1 1 0 0 1 1.712-.703l3.99 3.991a1 1 0 0 1 .001 1.424z', key: '1pfpix' },
    ],
  ],
  carrot: [
    ['path', { d: 'M15 16a1 1 0 0 0-7-7q-4 4-5.987 12.385a.5.5 0 0 0 .602.602Q11 20 15 16l-3-3', key: '1ta62j' }],
    ['path', { d: 'M15 9q4 4 7 0-3-4-7 0 4-4 0-7-4 3 0 7', key: '1svf7i' }],
    ['path', { d: 'm8 15-2.58-2.58', key: '7t238r' }],
  ],
  'carton-off': [
    ['path', { d: 'M10 10H5v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-1', key: 'brvjn' }],
    ['path', { d: 'M13 22v-9', key: '1nhnq0' }],
    ['path', { d: 'M13.902 8.245 16 6h-4.343', key: '19phw3' }],
    ['path', { d: 'M19 13.343V10a2 2 0 0 0-.539-1.367L16 6V3a1 1 0 0 0-1-1H9a1 1 0 0 0-.857.486', key: 'ecxnbt' }],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
    ['path', { d: 'M7.034 7.034 5.539 8.633A2 2 0 0 0 5 10', key: '5uvo6' }],
  ],
  carton: [
    [
      'path',
      {
        d: 'M13 22V10a2 2 0 0 1 .539-1.367L16 6H8L5.539 8.633A2 2 0 0 0 5 10v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V10a2 2 0 0 0-.539-1.367L16 6V3a1 1 0 0 0-1-1H9a1 1 0 0 0-1 1v3',
        key: 'blo97',
      },
    ],
    ['path', { d: 'M5 10h8', key: 'gs3i43' }],
  ],
  'case-lower': [
    ['path', { d: 'M10 9v7', key: 'ylp826' }],
    ['path', { d: 'M14 6v10', key: '1jy4vg' }],
    ['circle', { cx: '17.5', cy: '12.5', r: '3.5', key: '1a9481' }],
    ['circle', { cx: '6.5', cy: '12.5', r: '3.5', key: '2jlv1r' }],
  ],
  'case-sensitive': [
    ['path', { d: 'm2 16 4.039-9.69a.5.5 0 0 1 .923 0L11 16', key: 'd5nyq2' }],
    ['path', { d: 'M22 9v7', key: 'pvm9v3' }],
    ['path', { d: 'M3.304 13h6.392', key: '1q3zxz' }],
    ['circle', { cx: '18.5', cy: '12.5', r: '3.5', key: 'z97x68' }],
  ],
  'case-upper': [
    ['path', { d: 'M15 11h4.5a1 1 0 0 1 0 5h-4a.5.5 0 0 1-.5-.5v-9a.5.5 0 0 1 .5-.5h3a1 1 0 0 1 0 5', key: 'nxs35' }],
    ['path', { d: 'm2 16 4.039-9.69a.5.5 0 0 1 .923 0L11 16', key: 'd5nyq2' }],
    ['path', { d: 'M3.304 13h6.392', key: '1q3zxz' }],
  ],
  'cassette-tape': [
    ['rect', { width: '20', height: '16', x: '2', y: '4', rx: '2', key: '18n3k1' }],
    ['circle', { cx: '8', cy: '10', r: '2', key: '1xl4ub' }],
    ['path', { d: 'M8 12h8', key: '1wcyev' }],
    ['circle', { cx: '16', cy: '10', r: '2', key: 'r14t7q' }],
    ['path', { d: 'm6 20 .7-2.9A1.4 1.4 0 0 1 8.1 16h7.8a1.4 1.4 0 0 1 1.4 1l.7 3', key: 'l01ucn' }],
  ],
  cast: [
    ['path', { d: 'M2 8V6a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-6', key: '3zrzxg' }],
    ['path', { d: 'M2 12a9 9 0 0 1 8 8', key: 'g6cvee' }],
    ['path', { d: 'M2 16a5 5 0 0 1 4 4', key: '1y1dii' }],
    ['line', { x1: '2', x2: '2.01', y1: '20', y2: '20', key: 'xu2jvo' }],
  ],
  castle: [
    ['path', { d: 'M10 5V3', key: '1y54qe' }],
    ['path', { d: 'M14 5V3', key: 'm6isi' }],
    ['path', { d: 'M15 21v-3a3 3 0 0 0-6 0v3', key: 'lbp5hj' }],
    ['path', { d: 'M18 3v8', key: '2ollhf' }],
    ['path', { d: 'M18 5H6', key: '98imr9' }],
    ['path', { d: 'M22 11H2', key: '1lmjae' }],
    ['path', { d: 'M22 9v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9', key: '1rly83' }],
    ['path', { d: 'M6 3v8', key: 'csox7g' }],
  ],
  cat: [
    [
      'path',
      {
        d: 'M12 5c.67 0 1.35.09 2 .26 1.78-2 5.03-2.84 6.42-2.26 1.4.58-.42 7-.42 7 .57 1.07 1 2.24 1 3.44C21 17.9 16.97 21 12 21s-9-3-9-7.56c0-1.25.5-2.4 1-3.44 0 0-1.89-6.42-.5-7s4.72.23 6.5 2.23A9 9 0 0 1 12 5',
        key: '1atd7d',
      },
    ],
    ['path', { d: 'M8 14v.5', key: '1nzgdb' }],
    ['path', { d: 'M16 14v.5', key: '1lajdz' }],
    ['path', { d: 'M11.25 16.25h1.5L12 17z', key: 'w7jh35' }],
  ],
  'cctv-off': [
    [
      'path',
      {
        d: 'm12.309 6.652 4.797 2.401a1 1 0 0 1 .447 1.341l-.501 1.001.605.605h2.725a1 1 0 0 1 .894 1.447l-.724 1.448',
        key: 'e75roo',
      },
    ],
    [
      'path',
      {
        d: 'm15.166 15.166-.719 1.439a1 1 0 0 1-1.342.447L3.61 12.3a2.92 2.92 0 0 1-1.3-3.91L3.69 5.6a2.9 2.9 0 0 1 .873-1.037',
        key: '1h9o5r',
      },
    ],
    ['path', { d: 'M2 19h3.76a2 2 0 0 0 1.8-1.1l1.441-2.902', key: '1askrb' }],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
    ['path', { d: 'M2 21v-4', key: 'l40lih' }],
    ['path', { d: 'M7 9h.01', key: '19b3jx' }],
  ],
  cctv: [
    ['path', { d: 'M16.75 12h3.632a1 1 0 0 1 .894 1.447l-2.034 4.069a1 1 0 0 1-1.708.134l-2.124-2.97', key: 'ir91b5' }],
    [
      'path',
      {
        d: 'M17.106 9.053a1 1 0 0 1 .447 1.341l-3.106 6.211a1 1 0 0 1-1.342.447L3.61 12.3a2.92 2.92 0 0 1-1.3-3.91L3.69 5.6a2.92 2.92 0 0 1 3.92-1.3z',
        key: 'jlp8i1',
      },
    ],
    ['path', { d: 'M2 19h3.76a2 2 0 0 0 1.8-1.1L9 15', key: '19bib8' }],
    ['path', { d: 'M2 21v-4', key: 'l40lih' }],
    ['path', { d: 'M7 9h.01', key: '19b3jx' }],
  ],
  certificate: [
    ['path', { d: 'M12 10H6', key: '1xtf46' }],
    [
      'path',
      {
        d: 'm20.69 15.479 1.29 4.88a.5.5 0 0 1-.698.591l-1.843-.849a1 1 0 0 0-.879.001l-1.846.85a.5.5 0 0 1-.692-.593l1.29-4.88',
        key: 'vxcoa3',
      },
    ],
    ['path', { d: 'M22 6.675V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h8', key: '153tpa' }],
    ['path', { d: 'M6 14h4', key: '1pohh5' }],
    ['circle', { cx: '19', cy: '13', r: '3', key: '1rjyw2' }],
  ],
  'chart-area': [
    ['path', { d: 'M3 3v16a2 2 0 0 0 2 2h16', key: 'c24i48' }],
    [
      'path',
      {
        d: 'M7 11.207a.5.5 0 0 1 .146-.353l2-2a.5.5 0 0 1 .708 0l3.292 3.292a.5.5 0 0 0 .708 0l4.292-4.292a.5.5 0 0 1 .854.353V16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1z',
        key: 'q0gr47',
      },
    ],
  ],
  'chart-bar-big': [
    ['path', { d: 'M3 3v16a2 2 0 0 0 2 2h16', key: 'c24i48' }],
    ['rect', { x: '7', y: '13', width: '9', height: '4', rx: '1', key: '1iip1u' }],
    ['rect', { x: '7', y: '5', width: '12', height: '4', rx: '1', key: '1anskk' }],
  ],
  'chart-bar-decreasing': [
    ['path', { d: 'M3 3v16a2 2 0 0 0 2 2h16', key: 'c24i48' }],
    ['path', { d: 'M7 11h8', key: '1feolt' }],
    ['path', { d: 'M7 16h3', key: 'ur6vzw' }],
    ['path', { d: 'M7 6h12', key: 'sz5b0d' }],
  ],
  'chart-bar-increasing': [
    ['path', { d: 'M3 3v16a2 2 0 0 0 2 2h16', key: 'c24i48' }],
    ['path', { d: 'M7 11h8', key: '1feolt' }],
    ['path', { d: 'M7 16h12', key: 'wsnu98' }],
    ['path', { d: 'M7 6h3', key: 'w9rmul' }],
  ],
  'chart-bar-stacked': [
    ['path', { d: 'M11 13v4', key: 'vyy2rb' }],
    ['path', { d: 'M15 5v4', key: '1gx88a' }],
    ['path', { d: 'M3 3v16a2 2 0 0 0 2 2h16', key: 'c24i48' }],
    ['rect', { x: '7', y: '13', width: '9', height: '4', rx: '1', key: '1iip1u' }],
    ['rect', { x: '7', y: '5', width: '12', height: '4', rx: '1', key: '1anskk' }],
  ],
  'chart-bar': [
    ['path', { d: 'M3 3v16a2 2 0 0 0 2 2h16', key: 'c24i48' }],
    ['path', { d: 'M7 16h8', key: 'srdodz' }],
    ['path', { d: 'M7 11h12', key: '127s9w' }],
    ['path', { d: 'M7 6h3', key: 'w9rmul' }],
  ],
  'chart-bell-curve': [
    ['path', { d: 'M3 3v16a2 2 0 0 0 2 2h16', key: 'c24i48' }],
    ['path', { d: 'M7 16c3.5 0 2.5-10 6-10s2.5 10 6 10', key: '5h6g7j' }],
  ],
  'chart-candlestick': [
    ['path', { d: 'M9 5v4', key: '14uxtq' }],
    ['rect', { width: '4', height: '6', x: '7', y: '9', rx: '1', key: 'f4fvz0' }],
    ['path', { d: 'M9 15v2', key: 'r5rk32' }],
    ['path', { d: 'M17 3v2', key: '1l2re6' }],
    ['rect', { width: '4', height: '8', x: '15', y: '5', rx: '1', key: 'z38je5' }],
    ['path', { d: 'M17 13v3', key: '5l0wba' }],
    ['path', { d: 'M3 3v16a2 2 0 0 0 2 2h16', key: 'c24i48' }],
  ],
  'chart-column-big': [
    ['path', { d: 'M3 3v16a2 2 0 0 0 2 2h16', key: 'c24i48' }],
    ['rect', { x: '15', y: '5', width: '4', height: '12', rx: '1', key: 'q8uenq' }],
    ['rect', { x: '7', y: '8', width: '4', height: '9', rx: '1', key: 'sr5ea' }],
  ],
  'chart-column-decreasing': [
    ['path', { d: 'M13 17V9', key: '1fwyjl' }],
    ['path', { d: 'M18 17v-3', key: '1sqioe' }],
    ['path', { d: 'M3 3v16a2 2 0 0 0 2 2h16', key: 'c24i48' }],
    ['path', { d: 'M8 17V5', key: '1wzmnc' }],
  ],
  'chart-column-increasing': [
    ['path', { d: 'M13 17V9', key: '1fwyjl' }],
    ['path', { d: 'M18 17V5', key: 'sfb6ij' }],
    ['path', { d: 'M3 3v16a2 2 0 0 0 2 2h16', key: 'c24i48' }],
    ['path', { d: 'M8 17v-3', key: '17ska0' }],
  ],
  'chart-column-stacked': [
    ['path', { d: 'M11 13H7', key: 't0o9gq' }],
    ['path', { d: 'M19 9h-4', key: 'rera1j' }],
    ['path', { d: 'M3 3v16a2 2 0 0 0 2 2h16', key: 'c24i48' }],
    ['rect', { x: '15', y: '5', width: '4', height: '12', rx: '1', key: 'q8uenq' }],
    ['rect', { x: '7', y: '8', width: '4', height: '9', rx: '1', key: 'sr5ea' }],
  ],
  'chart-column': [
    ['path', { d: 'M3 3v16a2 2 0 0 0 2 2h16', key: 'c24i48' }],
    ['path', { d: 'M18 17V9', key: '2bz60n' }],
    ['path', { d: 'M13 17V5', key: '1frdt8' }],
    ['path', { d: 'M8 17v-3', key: '17ska0' }],
  ],
  'chart-gantt': [
    ['path', { d: 'M10 6h8', key: 'zvc2xc' }],
    ['path', { d: 'M12 16h6', key: 'yi5mkt' }],
    ['path', { d: 'M3 3v16a2 2 0 0 0 2 2h16', key: 'c24i48' }],
    ['path', { d: 'M8 11h7', key: 'wz2hg0' }],
  ],
  'chart-line': [
    ['path', { d: 'M3 3v16a2 2 0 0 0 2 2h16', key: 'c24i48' }],
    ['path', { d: 'm19 9-5 5-4-4-3 3', key: '2osh9i' }],
  ],
  'chart-network': [
    ['path', { d: 'm13.11 7.664 1.78 2.672', key: 'go2gg9' }],
    ['path', { d: 'm14.162 12.788-3.324 1.424', key: '11x848' }],
    ['path', { d: 'm20 4-6.06 1.515', key: '1wxxh7' }],
    ['path', { d: 'M3 3v16a2 2 0 0 0 2 2h16', key: 'c24i48' }],
    ['circle', { cx: '12', cy: '6', r: '2', key: '1jj5th' }],
    ['circle', { cx: '16', cy: '12', r: '2', key: '4ma0v8' }],
    ['circle', { cx: '9', cy: '15', r: '2', key: 'lf2ghp' }],
  ],
  'chart-no-axes-column-decreasing': [
    ['path', { d: 'M5 21V3', key: 'clc1r8' }],
    ['path', { d: 'M12 21V9', key: 'uvy0l4' }],
    ['path', { d: 'M19 21v-6', key: 'tkawy9' }],
  ],
  'chart-no-axes-column-increasing': [
    ['path', { d: 'M5 21v-6', key: '1hz6c0' }],
    ['path', { d: 'M12 21V9', key: 'uvy0l4' }],
    ['path', { d: 'M19 21V3', key: '11j9sm' }],
  ],
  'chart-no-axes-column': [
    ['path', { d: 'M5 21v-6', key: '1hz6c0' }],
    ['path', { d: 'M12 21V3', key: '1lcnhd' }],
    ['path', { d: 'M19 21V9', key: 'unv183' }],
  ],
  'chart-no-axes-combined': [
    ['path', { d: 'M12 16v5', key: 'zza2cw' }],
    ['path', { d: 'M16 14.639V21', key: '1s85h0' }],
    ['path', { d: 'M20 10.656V21', key: 'q45596' }],
    ['path', { d: 'm22 3-8.646 8.646a.5.5 0 0 1-.708 0L9.354 8.354a.5.5 0 0 0-.707 0L2 15', key: '1fw8x9' }],
    ['path', { d: 'M4 18.463V21', key: '1otddq' }],
    ['path', { d: 'M8 14.656V21', key: '1t2idw' }],
  ],
  'chart-no-axes-gantt': [
    ['path', { d: 'M6 5h12', key: 'fvfigv' }],
    ['path', { d: 'M4 12h10', key: 'oujl3d' }],
    ['path', { d: 'M12 19h8', key: 'baeox8' }],
  ],
  'chart-pie': [
    [
      'path',
      {
        d: 'M21 12c.552 0 1.005-.449.95-.998a10 10 0 0 0-8.953-8.951c-.55-.055-.998.398-.998.95v8a1 1 0 0 0 1 1z',
        key: 'pzmjnu',
      },
    ],
    ['path', { d: 'M21.21 15.89A10 10 0 1 1 8 2.83', key: 'k2fpak' }],
  ],
  'chart-quadrant': [
    ['path', { d: 'M13 3v18', key: 'k5a9nd' }],
    ['path', { d: 'M3 12h18', key: '1i2n21' }],
    ['path', { d: 'M3 3v16a2 2 0 0 0 2 2h16', key: 'c24i48' }],
    ['circle', { cx: '17.5', cy: '5.5', r: '.5', fill: 'currentColor', key: 'y69tsn' }],
    ['circle', { cx: '19.5', cy: '16.5', r: '.5', fill: 'currentColor', key: '1jlmcb' }],
    ['circle', { cx: '7.5', cy: '16.5', r: '.5', fill: 'currentColor', key: 'nkw3mc' }],
    ['circle', { cx: '7.5', cy: '7.5', r: '.5', fill: 'currentColor', key: 'kqv944' }],
  ],
  'chart-radar': [
    ['path', { d: 'M12 2v10', key: 'mnfbl' }],
    ['path', { d: 'm16 18 3.085-8.125L12 4.103 3.473 9.442l3.196 10.554z', key: 'h34id' }],
    ['path', { d: 'm2 9 10 3 6 9', key: 'rxmbgh' }],
    ['path', { d: 'm6 21 6-9 10-3', key: '4hdcm7' }],
  ],
  'chart-scatter': [
    ['circle', { cx: '7.5', cy: '7.5', r: '.5', fill: 'currentColor', key: 'kqv944' }],
    ['circle', { cx: '18.5', cy: '5.5', r: '.5', fill: 'currentColor', key: 'lysivs' }],
    ['circle', { cx: '11.5', cy: '11.5', r: '.5', fill: 'currentColor', key: 'byv1b8' }],
    ['circle', { cx: '7.5', cy: '16.5', r: '.5', fill: 'currentColor', key: 'nkw3mc' }],
    ['circle', { cx: '17.5', cy: '14.5', r: '.5', fill: 'currentColor', key: '1gjh6j' }],
    ['path', { d: 'M3 3v16a2 2 0 0 0 2 2h16', key: 'c24i48' }],
  ],
  'chart-spline': [
    ['path', { d: 'M3 3v16a2 2 0 0 0 2 2h16', key: 'c24i48' }],
    ['path', { d: 'M7 16c.5-2 1.5-7 4-7 2 0 2 3 4 3 2.5 0 4.5-5 5-7', key: 'lw07rv' }],
  ],
  'check-check': [
    ['path', { d: 'M18 6 7 17l-5-5', key: '116fxf' }],
    ['path', { d: 'm22 10-7.5 7.5L13 16', key: 'ke71qq' }],
  ],
  'check-line': [
    ['path', { d: 'M20 4 9 15', key: 'tzh5zw' }],
    ['path', { d: 'M21 19H3', key: '12649v' }],
    ['path', { d: 'm9 15-5-5', key: 'd5i1ca' }],
  ],
  check: [['path', { d: 'M20 6 9 17l-5-5', key: '1gmf2c' }]],
  cheese: [
    ['path', { d: 'M14 11a3 3 0 0 1-6 0 5 5 0 0 1 6 0', key: '144npm' }],
    [
      'path',
      {
        d: 'M14.292 2.436a1.55 1.55 0 0 1 1.463-.088l.278.13A10.33 10.33 0 0 1 22 11v8a2 2 0 0 1-2 2h-1.75a.28.28 0 0 1-.265-.25 2 2 0 0 0-3.97 0 .28.28 0 0 1-.265.25H4a2 2 0 0 1-2-2v-.75a.28.28 0 0 1 .25-.265 2 2 0 0 0-.046-3.975.21.21 0 0 1-.204-.214v-2.678a2 2 0 0 1 .952-1.703l6.062-3.732a.3.3 0 0 1 .27-.002A2.5 2.5 0 0 0 13 3.5l-.002-.104a.3.3 0 0 1 .122-.24z',
        key: 'hysckh',
      },
    ],
    ['path', { d: 'M22 11h-8', key: '1dqxjz' }],
    ['path', { d: 'M8 11H2', key: '1elyfg' }],
  ],
  'chef-hat': [
    ['path', { d: 'M10 11v5', key: 'urfl79' }],
    ['path', { d: 'M14 11v5', key: 'w9lfkh' }],
    [
      'path',
      {
        d: 'M6 12.65c0-.457-.316-.844-.727-1.041A4 4 0 0 1 7.52 4.034a1.53 1.53 0 0 0 1.367-.547 4 4 0 0 1 6.225 0 1.53 1.53 0 0 0 1.367.547 4 4 0 0 1 2.248 7.575c-.411.197-.727.584-.727 1.04V19a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2z',
        key: 'mvt599',
      },
    ],
    ['path', { d: 'M6 16h12', key: 'u522kt' }],
  ],
  cherry: [
    ['path', { d: 'M2 17a5 5 0 0 0 10 0c0-2.76-2.5-5-5-3-2.5-2-5 .24-5 3', key: '1d651z' }],
    ['path', { d: 'M12 17a5 5 0 0 0 10 0c0-2.76-2.5-5-5-3-2.5-2-5 .24-5 3', key: '4a493f' }],
    ['path', { d: 'M7 14c3.22-2.91 4.29-8.75 5-12 1.66 2.38 4.94 9 5 12', key: 'hqx58h' }],
    ['path', { d: 'M22 9c-4.29 0-7.14-2.33-10-7 5.71 0 10 4.67 10 7', key: 'qs30ae' }],
  ],
  'chess-bishop': [
    ['path', { d: 'M5 20a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v1a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1z', key: 'b89hwq' }],
    [
      'path',
      {
        d: 'M15 18c1.5-.615 3-2.461 3-4.923C18 8.769 14.5 4.462 12 2 9.5 4.462 6 8.77 6 13.077 6 15.539 7.5 17.385 9 18',
        key: '8jdkhx',
      },
    ],
    ['path', { d: 'm16 7-2.5 2.5', key: '1jq90w' }],
    ['path', { d: 'M9 2h6', key: '1jrp98' }],
  ],
  'chess-king': [
    ['path', { d: 'M4 20a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v1a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z', key: 'mqzwx6' }],
    [
      'path',
      {
        d: 'm6.7 18-1-1C4.35 15.682 3 14.09 3 12a5 5 0 0 1 4.95-5c1.584 0 2.7.455 4.05 1.818C13.35 7.455 14.466 7 16.05 7A5 5 0 0 1 21 12c0 2.082-1.359 3.673-2.7 5l-1 1',
        key: '1gdt1g',
      },
    ],
    ['path', { d: 'M10 4h4', key: '1xpv9s' }],
    ['path', { d: 'M12 2v6.818', key: 'b17a49' }],
  ],
  'chess-knight': [
    ['path', { d: 'M5 20a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v1a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1z', key: 'b89hwq' }],
    [
      'path',
      {
        d: 'M16.5 18c1-2 2.5-5 2.5-9a7 7 0 0 0-7-7H6.635a1 1 0 0 0-.768 1.64L7 5l-2.32 5.802a2 2 0 0 0 .95 2.526l2.87 1.456',
        key: 'axbnlq',
      },
    ],
    ['path', { d: 'm15 5 1.425-1.425', key: '15xz8w' }],
    ['path', { d: 'm17 8 1.53-1.53', key: '15zhqh' }],
    ['path', { d: 'M9.713 12.185 7 18', key: '1ocm0l' }],
  ],
  'chess-pawn': [
    ['path', { d: 'M5 20a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v1a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1z', key: 'b89hwq' }],
    ['path', { d: 'm14.5 10 1.5 8', key: 'cim3qy' }],
    ['path', { d: 'M7 10h10', key: '1101jm' }],
    ['path', { d: 'm8 18 1.5-8', key: 'ja3yjd' }],
    ['circle', { cx: '12', cy: '6', r: '4', key: '1frrej' }],
  ],
  'chess-queen': [
    ['path', { d: 'm10.68 5.499-.996 4.982a.65.65 0 0 1-1.131.295L5.885 7.663', key: '6f0cy4' }],
    ['path', { d: 'm13.32 5.5.995 4.98a.65.65 0 0 0 1.131.296l2.668-3.113', key: '81vwy9' }],
    ['path', { d: 'M20.428 8.952 17.5 18', key: 'ppcm61' }],
    ['path', { d: 'M4 20a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v1a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z', key: 'mqzwx6' }],
    ['path', { d: 'M6.5 18 3.571 8.952', key: '1cx6vq' }],
    ['circle', { cx: '12', cy: '4', r: '2', key: 'muu5ef' }],
    ['circle', { cx: '20', cy: '7', r: '2', key: '9w7p1x' }],
    ['circle', { cx: '4', cy: '7', r: '2', key: '1d9wy8' }],
  ],
  'chess-rook': [
    ['path', { d: 'M5 20a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v1a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1z', key: 'b89hwq' }],
    ['path', { d: 'M10 2v2', key: '7u0qdc' }],
    ['path', { d: 'M14 2v2', key: '6buw04' }],
    ['path', { d: 'm17 18-1-9', key: '10nd7q' }],
    ['path', { d: 'M6 2v5a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V2', key: 'uxf4yx' }],
    ['path', { d: 'M6 4h12', key: '1x2ag7' }],
    ['path', { d: 'm7 18 1-9', key: '1si9vq' }],
  ],
  'chevron-down': [['path', { d: 'm6 9 6 6 6-6', key: 'qrunsl' }]],
  'chevron-first': [
    ['path', { d: 'm17 18-6-6 6-6', key: '1yerx2' }],
    ['path', { d: 'M7 6v12', key: '1p53r6' }],
  ],
  'chevron-last': [
    ['path', { d: 'm7 18 6-6-6-6', key: 'lwmzdw' }],
    ['path', { d: 'M17 6v12', key: '1o0aio' }],
  ],
  'chevron-left': [['path', { d: 'm15 18-6-6 6-6', key: '1wnfg3' }]],
  'chevron-right': [['path', { d: 'm9 18 6-6-6-6', key: 'mthhwq' }]],
  'chevron-up': [['path', { d: 'm18 15-6-6-6 6', key: '153udz' }]],
  'chevrons-down-up-offset': [
    ['path', { d: 'm11 17 5-5 5 5', key: 'h4rkkc' }],
    ['path', { d: 'm3 7 5 5 5-5', key: '11jc5r' }],
  ],
  'chevrons-down-up': [
    ['path', { d: 'm7 20 5-5 5 5', key: '13a0gw' }],
    ['path', { d: 'm7 4 5 5 5-5', key: '1kwcof' }],
  ],
  'chevrons-down': [
    ['path', { d: 'm7 6 5 5 5-5', key: '1lc07p' }],
    ['path', { d: 'm7 13 5 5 5-5', key: '1d48rs' }],
  ],
  'chevrons-from-axis-dashed-horizontal': [
    ['path', { d: 'M10 12H8', key: 's88cx1' }],
    ['path', { d: 'M16 12h-2', key: '10asgb' }],
    ['path', { d: 'M22 12h-2', key: '14jgyd' }],
    ['path', { d: 'M4 12H2', key: 'rhcxmi' }],
    ['path', { d: 'm8 17 4 4 4-4', key: '1ul180' }],
    ['path', { d: 'm8 7 4-4 4 4', key: '1mr5q4' }],
  ],
  'chevrons-from-axis-dashed-vertical': [
    ['path', { d: 'M12 14v2', key: '8jcxud' }],
    ['path', { d: 'M12 20v2', key: '1lh1kg' }],
    ['path', { d: 'M12 2v2', key: 'tus03m' }],
    ['path', { d: 'M12 8v2', key: '1woqiv' }],
    ['path', { d: 'm17 8 4 4-4 4', key: '1wwaou' }],
    ['path', { d: 'm7 8-4 4 4 4', key: 'o5hrat' }],
  ],
  'chevrons-from-axis-horizontal': [
    ['path', { d: 'M22 12H2', key: 'v4uh5a' }],
    ['path', { d: 'm8 17 4 4 4-4', key: '1ul180' }],
    ['path', { d: 'm8 7 4-4 4 4', key: '1mr5q4' }],
  ],
  'chevrons-from-axis-vertical': [
    ['path', { d: 'M12 2v20', key: 't6zp3m' }],
    ['path', { d: 'm17 8 4 4-4 4', key: '1wwaou' }],
    ['path', { d: 'm7 8-4 4 4 4', key: 'o5hrat' }],
  ],
  'chevrons-left-right-ellipsis': [
    ['path', { d: 'M12 12h.01', key: '1mp3jc' }],
    ['path', { d: 'M16 12h.01', key: '1l6xoz' }],
    ['path', { d: 'm17 7 5 5-5 5', key: '1xlxn0' }],
    ['path', { d: 'm7 7-5 5 5 5', key: '19njba' }],
    ['path', { d: 'M8 12h.01', key: 'czm47f' }],
  ],
  'chevrons-left-right': [
    ['path', { d: 'm9 7-5 5 5 5', key: 'j5w590' }],
    ['path', { d: 'm15 7 5 5-5 5', key: '1bl6da' }],
  ],
  'chevrons-left': [
    ['path', { d: 'm11 17-5-5 5-5', key: '13zhaf' }],
    ['path', { d: 'm18 17-5-5 5-5', key: 'h8a8et' }],
  ],
  'chevrons-right-left-offset': [
    ['path', { d: 'm17 13-5-5 5-5', key: '1xfuvm' }],
    ['path', { d: 'm7 21 5-5-5-5', key: '1v4h2r' }],
  ],
  'chevrons-right-left': [
    ['path', { d: 'm20 17-5-5 5-5', key: '30x0n2' }],
    ['path', { d: 'm4 17 5-5-5-5', key: '16spf4' }],
  ],
  'chevrons-right': [
    ['path', { d: 'm6 17 5-5-5-5', key: 'xnjwq' }],
    ['path', { d: 'm13 17 5-5-5-5', key: '17xmmf' }],
  ],
  'chevrons-to-axis-dashed-horizontal': [
    ['path', { d: 'M10 12H8', key: 's88cx1' }],
    ['path', { d: 'M16 12h-2', key: '10asgb' }],
    ['path', { d: 'm16 21-4-4-4 4', key: 'a0jzry' }],
    ['path', { d: 'm16 3-4 4-4-4', key: 'agigjy' }],
    ['path', { d: 'M22 12h-2', key: '14jgyd' }],
    ['path', { d: 'M4 12H2', key: 'rhcxmi' }],
  ],
  'chevrons-to-axis-dashed-vertical': [
    ['path', { d: 'M12 14v2', key: '8jcxud' }],
    ['path', { d: 'M12 20v2', key: '1lh1kg' }],
    ['path', { d: 'M12 2v2', key: 'tus03m' }],
    ['path', { d: 'M12 8v2', key: '1woqiv' }],
    ['path', { d: 'm21 8-4 4 4 4', key: '1q168v' }],
    ['path', { d: 'm3 8 4 4-4 4', key: '1a3j6y' }],
  ],
  'chevrons-to-axis-horizontal': [
    ['path', { d: 'm16 21-4-4-4 4', key: 'a0jzry' }],
    ['path', { d: 'm16 3-4 4-4-4', key: 'agigjy' }],
    ['path', { d: 'M22 12H2', key: 'v4uh5a' }],
  ],
  'chevrons-to-axis-vertical': [
    ['path', { d: 'M12 2v20', key: 't6zp3m' }],
    ['path', { d: 'm21 8-4 4 4 4', key: '1q168v' }],
    ['path', { d: 'm3 8 4 4-4 4', key: '1a3j6y' }],
  ],
  'chevrons-up-down': [
    ['path', { d: 'm7 15 5 5 5-5', key: '1hf1tw' }],
    ['path', { d: 'm7 9 5-5 5 5', key: 'sgt6xg' }],
  ],
  'chevrons-up': [
    ['path', { d: 'm17 11-5-5-5 5', key: 'e8nh98' }],
    ['path', { d: 'm17 18-5-5-5 5', key: '2avn1x' }],
  ],
  'chocolate-bar': [
    ['path', { d: 'M12 2v10', key: 'mnfbl' }],
    [
      'path',
      { d: 'M17 12V4.4a.4.4 0 0 0-.4-.4A1.6 1.6 0 0 1 15 2.4a.4.4 0 0 0-.4-.4H9a2 2 0 0 0-2 2v8', key: '1etu7c' },
    ],
    [
      'path',
      {
        d: 'M5 14a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v2a1 1 0 0 1-1 1 2 2 0 0 1-.9-.203l-1.2-.594a2 2 0 0 0-1.8 0l-1.2.594a2 2 0 0 1-1.8 0l-1.2-.594a2 2 0 0 0-1.8 0l-1.2.594a2 2 0 0 1-.9.198A1 1 0 0 1 5 16z',
        key: 'uf7nb9',
      },
    ],
    ['path', { d: 'M7 16.748V20a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2v-3.252', key: 'zfq41y' }],
    ['path', { d: 'M7 7h10', key: 'udp07y' }],
  ],
  church: [
    ['path', { d: 'M10 9h4', key: 'u4k05v' }],
    ['path', { d: 'M12 7v5', key: 'ma6bk' }],
    ['path', { d: 'M14 21v-3a2 2 0 0 0-4 0v3', key: '1rgiei' }],
    [
      'path',
      {
        d: 'm18 9 3.52 2.147a1 1 0 0 1 .48.854V19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-6.999a1 1 0 0 1 .48-.854L6 9',
        key: 'flvdwo',
      },
    ],
    ['path', { d: 'M6 21V7a1 1 0 0 1 .376-.782l5-3.999a1 1 0 0 1 1.249.001l5 4A1 1 0 0 1 18 7v14', key: 'a5i0n2' }],
  ],
  'cigarette-off': [
    ['path', { d: 'M12 12H3a1 1 0 0 0-1 1v2a1 1 0 0 0 1 1h13', key: '1gdiyg' }],
    ['path', { d: 'M18 8c0-2.5-2-2.5-2-5', key: '1il607' }],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
    ['path', { d: 'M21 12a1 1 0 0 1 1 1v2a1 1 0 0 1-.5.866', key: '166zjj' }],
    ['path', { d: 'M22 8c0-2.5-2-2.5-2-5', key: '1gah44' }],
    ['path', { d: 'M7 12v4', key: 'jqww69' }],
  ],
  cigarette: [
    ['path', { d: 'M17 12H3a1 1 0 0 0-1 1v2a1 1 0 0 0 1 1h14', key: '1mb5g1' }],
    ['path', { d: 'M18 8c0-2.5-2-2.5-2-5', key: '1il607' }],
    ['path', { d: 'M21 16a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1', key: '1yl5r7' }],
    ['path', { d: 'M22 8c0-2.5-2-2.5-2-5', key: '1gah44' }],
    ['path', { d: 'M7 12v4', key: 'jqww69' }],
  ],
  cinema: [
    ['path', { d: 'M14 22a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2', key: 'blhn0j' }],
    [
      'path',
      {
        d: 'M15.03 8.44a.65.65 0 0 1 0 1.12l-4.06 2.35a.64.64 0 0 1-.97-.56v-4.7a.647.647 0 0 1 .96-.56z',
        key: '14to2k',
      },
    ],
    ['path', { d: 'M2 22a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2', key: '1qb2s4' }],
    ['rect', { x: '2', y: '2', width: '20', height: '14', rx: '2', key: '41bkgk' }],
  ],
  'circle-arrow-down-left-exit': [
    ['path', { d: 'M2 12a10 10 0 1 1 10 10', key: '1yn6ov' }],
    ['path', { d: 'm2 22 10-10', key: '28ilpk' }],
    ['path', { d: 'M8 22H2v-6', key: 'sulq54' }],
  ],
  'circle-arrow-down-right-exit': [
    ['path', { d: 'M12 22a10 10 0 1 1 10-10', key: '130bv5' }],
    ['path', { d: 'M22 22 12 12', key: '131aw7' }],
    ['path', { d: 'M22 16v6h-6', key: '1gvm70' }],
  ],
  'circle-arrow-down': [
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
    ['path', { d: 'M12 8v8', key: 'napkw2' }],
    ['path', { d: 'm8 12 4 4 4-4', key: 'k98ssh' }],
  ],
  'circle-arrow-left': [
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
    ['path', { d: 'm12 8-4 4 4 4', key: '15vm53' }],
    ['path', { d: 'M16 12H8', key: '1fr5h0' }],
  ],
  'circle-arrow-right': [
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
    ['path', { d: 'm12 16 4-4-4-4', key: '1i9zcv' }],
    ['path', { d: 'M8 12h8', key: '1wcyev' }],
  ],
  'circle-arrow-up-left-exit': [
    ['path', { d: 'M2 8V2h6', key: 'hiwtdz' }],
    ['path', { d: 'm2 2 10 10', key: '1oh8rs' }],
    ['path', { d: 'M12 2A10 10 0 1 1 2 12', key: 'rrk4fa' }],
  ],
  'circle-arrow-up-right-exit': [
    ['path', { d: 'M22 12A10 10 0 1 1 12 2', key: '1fm58d' }],
    ['path', { d: 'M22 2 12 12', key: 'yg2myt' }],
    ['path', { d: 'M16 2h6v6', key: 'zan5cs' }],
  ],
  'circle-arrow-up': [
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
    ['path', { d: 'm16 12-4-4-4 4', key: '177agl' }],
    ['path', { d: 'M12 16V8', key: '1sbj14' }],
  ],
  'circle-bounce': [
    ['path', { d: 'M2 13c2.5.5 5 4 5 8 0-2.16 1.813-7.536 6-11.293', key: '1pb05s' }],
    ['circle', { cx: '19', cy: '6', r: '3', key: '108a5v' }],
  ],
  'circle-check-big': [
    ['path', { d: 'M21.801 10A10 10 0 1 1 17 3.335', key: 'yps3ct' }],
    ['path', { d: 'm9 11 3 3L22 4', key: '1pflzl' }],
  ],
  'circle-check': [
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
    ['path', { d: 'm16 9-5.5 5.5L8 12', key: 'xofnsj' }],
  ],
  'circle-chevron-down': [
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
    ['path', { d: 'm16 10-4 4-4-4', key: '894hmk' }],
  ],
  'circle-chevron-left': [
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
    ['path', { d: 'm14 16-4-4 4-4', key: 'ojs7w8' }],
  ],
  'circle-chevron-right': [
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
    ['path', { d: 'm10 8 4 4-4 4', key: '1wy4r4' }],
  ],
  'circle-chevron-up': [
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
    ['path', { d: 'm8 14 4-4 4 4', key: 'fy2ptz' }],
  ],
  'circle-chevrons-down': [
    ['path', { d: 'm9 14 3 3 3-3', key: '1vlpn6' }],
    ['path', { d: 'm9 8 3 3 3-3', key: '1tef8f' }],
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
  ],
  'circle-chevrons-left': [
    ['path', { d: 'm10 9-3 3 3 3', key: '1oro0q' }],
    ['path', { d: 'm16 9-3 3 3 3', key: '1p0und' }],
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
  ],
  'circle-chevrons-right': [
    ['path', { d: 'm14 15 3-3-3-3', key: 'bz13h7' }],
    ['path', { d: 'm8 15 3-3-3-3', key: '1l0zh6' }],
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
  ],
  'circle-chevrons-up': [
    ['path', { d: 'm15 10-3-3-3 3', key: '1xozng' }],
    ['path', { d: 'm15 16-3-3-3 3', key: '18k5mb' }],
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
  ],
  'circle-dashed-check': [
    ['path', { d: 'M10.1 2.182a10 10 0 0 1 3.8 0', key: '5ilxe3' }],
    ['path', { d: 'M13.9 21.818a10 10 0 0 1-3.8 0', key: '11zvb9' }],
    ['path', { d: 'm16 9-5.5 5.5L8 12', key: 'xofnsj' }],
    ['path', { d: 'M17.609 3.721a10 10 0 0 1 2.69 2.7', key: '1iw5b2' }],
    ['path', { d: 'M2.182 13.9a10 10 0 0 1 0-3.8', key: 'c0bmvh' }],
    ['path', { d: 'M20.279 17.609a10 10 0 0 1-2.7 2.69', key: '1ruxm7' }],
    ['path', { d: 'M21.818 10.1a10 10 0 0 1 0 3.8', key: 'qkgqxc' }],
    ['path', { d: 'M3.721 6.391a10 10 0 0 1 2.7-2.69', key: '1mcia2' }],
    ['path', { d: 'M6.391 20.279a10 10 0 0 1-2.69-2.7', key: '1fvljs' }],
  ],
  'circle-dashed': [
    ['path', { d: 'M10.1 2.182a10 10 0 0 1 3.8 0', key: '5ilxe3' }],
    ['path', { d: 'M13.9 21.818a10 10 0 0 1-3.8 0', key: '11zvb9' }],
    ['path', { d: 'M17.609 3.721a10 10 0 0 1 2.69 2.7', key: '1iw5b2' }],
    ['path', { d: 'M2.182 13.9a10 10 0 0 1 0-3.8', key: 'c0bmvh' }],
    ['path', { d: 'M20.279 17.609a10 10 0 0 1-2.7 2.69', key: '1ruxm7' }],
    ['path', { d: 'M21.818 10.1a10 10 0 0 1 0 3.8', key: 'qkgqxc' }],
    ['path', { d: 'M3.721 6.391a10 10 0 0 1 2.7-2.69', key: '1mcia2' }],
    ['path', { d: 'M6.391 20.279a10 10 0 0 1-2.69-2.7', key: '1fvljs' }],
  ],
  'circle-divide': [
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
    ['line', { x1: '8', x2: '16', y1: '12', y2: '12', key: '1jonct' }],
    ['line', { x1: '12', x2: '12', y1: '16', y2: '16', key: 'aqc6ln' }],
    ['line', { x1: '12', x2: '12', y1: '8', y2: '8', key: '1mkcni' }],
  ],
  'circle-dollar-sign': [
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
    ['path', { d: 'M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8', key: '1h4pet' }],
    ['path', { d: 'M12 18V6', key: 'zqpxq5' }],
  ],
  'circle-dot-dashed': [
    ['path', { d: 'M10.1 2.18a9.9 9.9 0 0 1 3.8 0', key: '14fzzk' }],
    ['path', { d: 'M17.6 3.71a10 10 0 0 1 2.69 2.7', key: 'syg7i2' }],
    ['path', { d: 'M21.82 10.1a9.9 9.9 0 0 1 0 3.8', key: '1540kr' }],
    ['path', { d: 'M20.29 17.6a10 10 0 0 1-2.7 2.69', key: 'poapyj' }],
    ['path', { d: 'M13.9 21.82a9.9 9.9 0 0 1-3.8 0', key: 'znorl9' }],
    ['path', { d: 'M6.4 20.29a10 10 0 0 1-2.69-2.7', key: '10cjs3' }],
    ['path', { d: 'M2.18 13.9a9.9 9.9 0 0 1 0-3.8', key: '11srxy' }],
    ['path', { d: 'M3.71 6.4a10 10 0 0 1 2.7-2.69', key: 'roxfvp' }],
    ['circle', { cx: '12', cy: '12', r: '1', key: '41hilf' }],
  ],
  'circle-dot': [
    ['circle', { cx: '12', cy: '12', r: '1', key: '41hilf' }],
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
  ],
  'circle-ellipsis': [
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
    ['path', { d: 'M17 12h.01', key: '1m0b6t' }],
    ['path', { d: 'M12 12h.01', key: '1mp3jc' }],
    ['path', { d: 'M7 12h.01', key: 'eqddd0' }],
  ],
  'circle-equal': [
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
    ['path', { d: 'M7 10h10', key: '1101jm' }],
    ['path', { d: 'M7 14h10', key: '1mhdw3' }],
  ],
  'circle-euro': [
    ['path', { d: 'M15 9.4a4 4 0 1 0 0 5.2', key: '1makmb' }],
    ['path', { d: 'M7 12h5', key: 'gblrwe' }],
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
  ],
  'circle-exclamation-point': [
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
    ['line', { x1: '12', x2: '12', y1: '8', y2: '12', key: '1pkeuh' }],
    ['line', { x1: '12', x2: '12.01', y1: '16', y2: '16', key: '4dfq90' }],
  ],
  'circle-fading-arrow-up': [
    ['path', { d: 'M12 2a10 10 0 0 1 7.38 16.75', key: '175t95' }],
    ['path', { d: 'm16 12-4-4-4 4', key: '177agl' }],
    ['path', { d: 'M12 16V8', key: '1sbj14' }],
    ['path', { d: 'M2.5 8.875a10 10 0 0 0-.5 3', key: '1vce0s' }],
    ['path', { d: 'M2.83 16a10 10 0 0 0 2.43 3.4', key: 'o3fkw4' }],
    ['path', { d: 'M4.636 5.235a10 10 0 0 1 .891-.857', key: '1szpfk' }],
    ['path', { d: 'M8.644 21.42a10 10 0 0 0 7.631-.38', key: '9yhvd4' }],
  ],
  'circle-fading-check': [
    ['path', { d: 'M12 2a10 10 0 0 1 7.38 16.75', key: '175t95' }],
    ['path', { d: 'm16 9-5.5 5.5L8 12', key: 'xofnsj' }],
    ['path', { d: 'M2.5 8.875a10 10 0 0 0-.5 3', key: '1vce0s' }],
    ['path', { d: 'M2.83 16a10 10 0 0 0 2.43 3.4', key: 'o3fkw4' }],
    ['path', { d: 'M4.636 5.235a10 10 0 0 1 .891-.857', key: '1szpfk' }],
    ['path', { d: 'M8.644 21.42a10 10 0 0 0 7.631-.38', key: '9yhvd4' }],
  ],
  'circle-fading-play': [
    ['path', { d: 'M12 2a10 10 0 0 1 7.38 16.75', key: '175t95' }],
    [
      'path',
      {
        d: 'M9 9.003a1 1 0 0 1 1.517-.859l4.997 2.997a1 1 0 0 1 0 1.718l-4.997 2.997A1 1 0 0 1 9 14.996z',
        key: 'kmsa83',
      },
    ],
    ['path', { d: 'M2.5 8.875a10 10 0 0 0-.5 3', key: '1vce0s' }],
    ['path', { d: 'M2.83 16a10 10 0 0 0 2.43 3.4', key: 'o3fkw4' }],
    ['path', { d: 'M4.636 5.235a10 10 0 0 1 .891-.857', key: '1szpfk' }],
    ['path', { d: 'M8.644 21.42a10 10 0 0 0 7.631-.38', key: '9yhvd4' }],
  ],
  'circle-fading-plus': [
    ['path', { d: 'M12 2a10 10 0 0 1 7.38 16.75', key: '175t95' }],
    ['path', { d: 'M12 8v8', key: 'napkw2' }],
    ['path', { d: 'M16 12H8', key: '1fr5h0' }],
    ['path', { d: 'M2.5 8.875a10 10 0 0 0-.5 3', key: '1vce0s' }],
    ['path', { d: 'M2.83 16a10 10 0 0 0 2.43 3.4', key: 'o3fkw4' }],
    ['path', { d: 'M4.636 5.235a10 10 0 0 1 .891-.857', key: '1szpfk' }],
    ['path', { d: 'M8.644 21.42a10 10 0 0 0 7.631-.38', key: '9yhvd4' }],
  ],
  'circle-gauge': [
    ['path', { d: 'M15.6 2.7a10 10 0 1 0 5.7 5.7', key: '1e0p6d' }],
    ['circle', { cx: '12', cy: '12', r: '2', key: '1c9p78' }],
    ['path', { d: 'M13.4 10.6 19 5', key: '1kr7tw' }],
  ],
  'circle-letter-a': [
    ['path', { d: 'M15 14H9', key: 'u4f7rb' }],
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
    ['path', { d: 'm8 16 3.453-7.648a.6.6 0 0 1 1.094 0L16 16', key: '26tkhz' }],
  ],
  'circle-letter-b': [
    [
      'path',
      {
        d: 'M9 12h4.846a2.24 2.24 0 0 1 1.523.586 2 2 0 0 1 .001 2.828 2.24 2.24 0 0 1-1.524.586H9.5a.5.5 0 0 1-.5-.5v-7a.5.5 0 0 1 .5-.5H13a2 2 0 0 1 0 4',
        key: '64e4qj',
      },
    ],
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
  ],
  'circle-letter-c': [
    ['path', { d: 'M15 9.354a4 4 0 1 0 0 5.292', key: '8xfhbo' }],
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
  ],
  'circle-letter-d': [
    ['path', { d: 'M12 8a4 4 0 0 1 0 8H9.412A.41.41 0 0 1 9 15.588V8.412A.41.41 0 0 1 9.412 8z', key: 'h6f8jz' }],
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
  ],
  'circle-letter-e': [
    ['path', { d: 'M15 8H9.5a.5.5 0 0 0-.5.5v7a.5.5 0 0 0 .5.5H15', key: '1qch15' }],
    ['path', { d: 'M9 12h4', key: 'wrur8x' }],
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
  ],
  'circle-letter-f': [
    ['path', { d: 'M9 16V8.5a.5.5 0 0 1 .5-.5H15', key: '14bvk2' }],
    ['path', { d: 'M9 12h4', key: 'wrur8x' }],
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
  ],
  'circle-letter-g': [
    ['path', { d: 'M12.5 12H15v2.268a.88.88 0 0 1-.263.65A4 4 0 1 1 12 8h2.5', key: 'albcz8' }],
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
  ],
  'circle-letter-h': [
    ['path', { d: 'M9 16V8', key: 'ydmt1j' }],
    ['path', { d: 'M15 16V8', key: '1pg9zw' }],
    ['path', { d: 'M9 12h6', key: '1c52cq' }],
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
  ],
  'circle-letter-i': [
    ['path', { d: 'M12 16V8', key: '1sbj14' }],
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
  ],
  'circle-letter-j': [
    ['path', { d: 'M14 8v5.5a1 1 0 0 1-5 0V13', key: '1okwy3' }],
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
  ],
  'circle-letter-k': [
    ['path', { d: 'M9 16V8', key: 'ydmt1j' }],
    ['path', { d: 'm11 12 4 4', key: '12i9ze' }],
    ['path', { d: 'm15 8-6 6', key: 'r7kjba' }],
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
  ],
  'circle-letter-l': [
    ['path', { d: 'M9 8v7.5a.5.5 0 0 0 .5.5H15', key: 'oor4up' }],
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
  ],
  'circle-letter-m': [
    [
      'path',
      { d: 'M8 16.001v-7.5a.5.5 0 0 1 .9-.3l2.7 3.599a.5.5 0 0 0 .8 0l2.7-3.6a.5.5 0 0 1 .9.3v7.501', key: '1triz2' },
    ],
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
  ],
  'circle-letter-n': [
    ['path', { d: 'M9 16V8.576a.496.496 0 0 1 .937-.243l4.126 7.43A.496.496 0 0 0 15 15.52V8', key: '197qqd' }],
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
  ],
  'circle-letter-o': [
    ['circle', { cx: '12', cy: '12', r: '4', key: '4exip2' }],
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
  ],
  'circle-letter-p-off': [
    ['path', { d: 'M12 12h1a2 2 0 0 0 0-4H9.5a.5.5 0 0 0-.5.5V9', key: 'c52rfz' }],
    ['path', { d: 'M15.652 21.31A10 10 0 0 1 2.691 8.348', key: 'ywukzc' }],
    ['path', { d: 'M22 22 2 2', key: '1r8tn9' }],
    ['path', { d: 'M4.929 4.929a10 10 0 0 1 16.729 4.483 10 10 0 0 1-2.588 9.658', key: 'yvl1ri' }],
    ['path', { d: 'M9 14.657V16', key: '16yar1' }],
  ],
  'circle-letter-p': [
    ['path', { d: 'M9 12h4a2 2 0 0 0 0-4H9.5a.5.5 0 0 0-.5.5V16', key: '15uh3t' }],
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
  ],
  'circle-letter-q': [
    ['circle', { cx: '12', cy: '12', r: '4', key: '4exip2' }],
    ['path', { d: 'm16 16-2.5-2.5', key: 'fmqegn' }],
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
  ],
  'circle-letter-r': [
    ['path', { d: 'm11 12 4 4', key: '12i9ze' }],
    ['path', { d: 'M9 12h4a2 2 0 0 0 0-4H9.5a.5.5 0 0 0-.5.5V16', key: '15uh3t' }],
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
  ],
  'circle-letter-s': [
    ['path', { d: 'M14.5 8H11a2 2 0 1 0 0 4h2a2 2 0 1 1 0 4H9', key: '86vaur' }],
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
  ],
  'circle-letter-t': [
    ['path', { d: 'M12 16V8', key: '1sbj14' }],
    ['path', { d: 'M9 8h6', key: '209ih4' }],
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
  ],
  'circle-letter-u': [
    ['path', { d: 'M15 8v5a3 3 0 1 1-6 0V8', key: '17gkvj' }],
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
  ],
  'circle-letter-v': [
    ['path', { d: 'm9 8 2.525 7.66a.5.5 0 0 0 .95 0L15 8', key: '1arqi6' }],
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
  ],
  'circle-letter-w': [
    [
      'path',
      {
        d: 'm16 8-1.591 7.598a.497.497 0 0 1-.97.038l-.96-3.276a.5.5 0 0 0-.959 0l-.96 3.276a.496.496 0 0 1-.969-.038L8 8',
        key: '1v78ba',
      },
    ],
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
  ],
  'circle-letter-x': [
    ['path', { d: 'm9 16 6-8', key: '1u7o9k' }],
    ['path', { d: 'm9 8 6 8', key: '1csz0j' }],
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
  ],
  'circle-letter-y': [
    ['path', { d: 'm9 8 3 4 3-4', key: '1ydu8c' }],
    ['path', { d: 'M12 12v4', key: 'tww15h' }],
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
  ],
  'circle-letter-z': [
    ['path', { d: 'M9 8h5.501a.5.5 0 0 1 .37.836L9.13 15.164A.5.5 0 0 0 9.5 16H15', key: 'hctxk0' }],
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
  ],
  'circle-list': [
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
    ['path', { d: 'M12 12h4', key: 'w5xkqz' }],
    ['path', { d: 'M12 16h4', key: 'n85exb' }],
    ['path', { d: 'M12 8h4', key: '1uierf' }],
    ['path', { d: 'M8 12h.01', key: 'czm47f' }],
    ['path', { d: 'M8 16h.01', key: '18s6g9' }],
    ['path', { d: 'M8 8h.01', key: '1e4136' }],
  ],
  'circle-minus': [
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
    ['path', { d: 'M8 12h8', key: '1wcyev' }],
  ],
  'circle-off': [
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
    ['path', { d: 'M8.35 2.69A10 10 0 0 1 21.3 15.65', key: '1pfsoa' }],
    ['path', { d: 'M19.08 19.08A10 10 0 1 1 4.92 4.92', key: '1ablyi' }],
  ],
  'circle-pause': [
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
    ['line', { x1: '10', x2: '10', y1: '15', y2: '9', key: 'c1nkhi' }],
    ['line', { x1: '14', x2: '14', y1: '15', y2: '9', key: 'h65svq' }],
  ],
  'circle-percent': [
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
    ['path', { d: 'm15 9-6 6', key: '1uzhvr' }],
    ['path', { d: 'M9 9h.01', key: '1q5me6' }],
    ['path', { d: 'M15 15h.01', key: 'lqbp3k' }],
  ],
  'circle-person-arms-spread': [
    ['path', { d: 'm15 17-3-3', key: 'okflp1' }],
    ['path', { d: 'M8 10s2 1 4 1 4-1 4-1', key: '10tuha' }],
    ['path', { d: 'm9 17 3-3v-3', key: '15flq3' }],
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
    ['circle', { cx: '12', cy: '7', r: '.5', fill: 'currentColor', key: '1wkdcj' }],
  ],
  'circle-pile': [
    ['circle', { cx: '12', cy: '19', r: '2', key: '13j0tp' }],
    ['circle', { cx: '12', cy: '5', r: '2', key: 'f1ur92' }],
    ['circle', { cx: '16', cy: '12', r: '2', key: '4ma0v8' }],
    ['circle', { cx: '20', cy: '19', r: '2', key: '1obnsp' }],
    ['circle', { cx: '4', cy: '19', r: '2', key: 'p3m9r0' }],
    ['circle', { cx: '8', cy: '12', r: '2', key: '1nvbw3' }],
  ],
  'circle-play': [
    [
      'path',
      {
        d: 'M9 9.003a1 1 0 0 1 1.517-.859l4.997 2.997a1 1 0 0 1 0 1.718l-4.997 2.997A1 1 0 0 1 9 14.996z',
        key: 'kmsa83',
      },
    ],
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
  ],
  'circle-plus': [
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
    ['path', { d: 'M8 12h8', key: '1wcyev' }],
    ['path', { d: 'M12 8v8', key: 'napkw2' }],
  ],
  'circle-pound-sterling': [
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
    ['path', { d: 'M10 16V9.5a1 1 0 0 1 5 0', key: '1i1are' }],
    ['path', { d: 'M8 12h4', key: 'qz6y1c' }],
    ['path', { d: 'M8 16h7', key: 'sbedsn' }],
  ],
  'circle-power': [
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
    ['path', { d: 'M12 7v4', key: 'xawao1' }],
    ['path', { d: 'M7.998 9.003a5 5 0 1 0 8-.005', key: '1pek45' }],
  ],
  'circle-question-mark': [
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
    ['path', { d: 'M9 9.5a3 2.5 0 0 1 6 0c0 2-2 2-3 3.5', key: '1k8m61' }],
    ['path', { d: 'M12 17h.01', key: 'p32p05' }],
  ],
  'circle-slash-2': [
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
    ['path', { d: 'M22 2 2 22', key: 'y4kqgn' }],
  ],
  'circle-slash': [
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
    ['line', { x1: '9', x2: '15', y1: '15', y2: '9', key: '1dfufj' }],
  ],
  'circle-small': [['circle', { cx: '12', cy: '12', r: '6', key: '1vlfrh' }]],
  'circle-speed-lines': [
    ['path', { d: 'M6 12H2', key: '17rm5b' }],
    ['path', { d: 'M7.338 17H4', key: '1i2l7c' }],
    ['path', { d: 'M7.338 7H3.5', key: '1xjx2w' }],
    ['circle', { cx: '16', cy: '12', r: '6', key: '147qvv' }],
  ],
  'circle-star': [
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
    [
      'path',
      {
        d: 'M11.051 7.616a1 1 0 0 1 1.909.024l.737 1.452a1 1 0 0 0 .737.535l1.634.256a1 1 0 0 1 .588 1.806l-1.172 1.168a1 1 0 0 0-.282.866l.259 1.613a1 1 0 0 1-1.541 1.134l-1.465-.75a1 1 0 0 0-.912 0l-1.465.75a1 1 0 0 1-1.539-1.133l.258-1.613a1 1 0 0 0-.282-.867l-1.156-1.152a1 1 0 0 1 .572-1.822l1.633-.256a1 1 0 0 0 .737-.535z',
        key: '285bvi',
      },
    ],
  ],
  'circle-stop': [
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
    ['rect', { x: '9', y: '9', width: '6', height: '6', rx: '1', key: '1ssd4o' }],
  ],
  'circle-user-round': [
    ['path', { d: 'M17.925 20.056a6 6 0 0 0-11.851.001', key: 'z69sun' }],
    ['circle', { cx: '12', cy: '11', r: '4', key: '1gt34v' }],
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
  ],
  'circle-user': [
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
    ['circle', { cx: '12', cy: '10', r: '3', key: 'ilqhr7' }],
    ['path', { d: 'M7 20.662V19a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v1.662', key: '154egf' }],
  ],
  'circle-x': [
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
    ['path', { d: 'm15 9-6 6', key: '1uzhvr' }],
    ['path', { d: 'm9 9 6 6', key: 'z0biqf' }],
  ],
  circle: [['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }]],
  'circuit-board': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['path', { d: 'M11 9h4a2 2 0 0 0 2-2V3', key: '1ve2rv' }],
    ['circle', { cx: '9', cy: '9', r: '2', key: 'af1f0g' }],
    ['path', { d: 'M7 21v-4a2 2 0 0 1 2-2h4', key: '1fwkro' }],
    ['circle', { cx: '15', cy: '15', r: '2', key: '3i40o0' }],
  ],
  citrus: [
    [
      'path',
      { d: 'M21.66 17.67a1.08 1.08 0 0 1-.04 1.6A12 12 0 0 1 4.73 2.38a1.1 1.1 0 0 1 1.61-.04z', key: '4ite01' },
    ],
    ['path', { d: 'M19.65 15.66A8 8 0 0 1 8.35 4.34', key: '1gxipu' }],
    ['path', { d: 'm14 10-5.5 5.5', key: '92pfem' }],
    ['path', { d: 'M14 17.85V10H6.15', key: 'xqmtsk' }],
  ],
  clapperboard: [
    ['path', { d: 'm12.296 3.464 3.02 3.956', key: 'qash78' }],
    ['path', { d: 'M20.2 6 3 11l-.9-2.4c-.3-1.1.3-2.2 1.3-2.5l13.5-4c1.1-.3 2.2.3 2.5 1.3z', key: '1h7j8b' }],
    ['path', { d: 'M3 11h18v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z', key: '4lm6w1' }],
    ['path', { d: 'm6.18 5.276 3.1 3.899', key: 'zjj9t3' }],
  ],
  'clef-alto': [
    ['path', { d: 'M10 4v16', key: '14ds90' }],
    [
      'path',
      { d: 'M14 4.764a3 3 0 1 1-.152 4.327A4 4 0 0 1 10 12a4 4 0 0 1 3.848 2.909A3 3 0 1 1 14 19.236', key: 'udi1dj' },
    ],
    ['path', { d: 'M6 4v16', key: 'n0nszo' }],
  ],
  'clef-bass': [
    ['path', { d: 'M19 11h.01', key: '6rud08' }],
    ['path', { d: 'M19 6h.01', key: '1ngg9n' }],
    ['path', { d: 'M5 8c0-4 4-4 4-4 6 0 6 6 6 6 0 7-10 11-10 11', key: '149hcj' }],
    ['circle', { cx: '7', cy: '8', r: '2', key: 'p5re1b' }],
  ],
  'clef-treble': [
    [
      'path',
      {
        d: 'M10.586 21.414a2 2 0 0 0 3.378-1.791L11.036 4.377a2 2 0 1 1 3.378 1.037C12.414 7.414 7 8 7 13a5 5 0 0 0 5 5 5 4 0 0 0 5-4 3 3 0 0 0-3-3 3 2 0 0 0-3 2',
        key: '1v9z72',
      },
    ],
  ],
  'clipboard-check': [
    ['rect', { width: '8', height: '4', x: '8', y: '2', rx: '1', ry: '1', key: 'tgr4d6' }],
    ['path', { d: 'M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2', key: '116196' }],
    ['path', { d: 'm9 14 2 2 4-4', key: 'df797q' }],
  ],
  'clipboard-clock': [
    ['path', { d: 'M16 4h2a2 2 0 0 1 2 2v2.512', key: '1j4w5e' }],
    ['path', { d: 'M17 15.5v1.7l1 .625', key: '100ewj' }],
    ['path', { d: 'M8 4H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h3.516', key: 'w6zkfw' }],
    ['circle', { cx: '17', cy: '17', r: '5', key: '1op1d2' }],
    ['rect', { x: '8', y: '2', width: '8', height: '4', rx: '1', key: 'ublpy' }],
  ],
  'clipboard-copy': [
    ['path', { d: 'm15 11-3 3 3 3', key: '1g901y' }],
    ['path', { d: 'M16 4h2a2 2 0 0 1 2 2v4', key: '3hqy98' }],
    ['path', { d: 'M20 14h-8', key: '1v78r0' }],
    ['path', { d: 'M8 4H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2', key: '4jdomd' }],
    ['rect', { x: '8', y: '2', width: '8', height: '4', rx: '1', key: 'ublpy' }],
  ],
  'clipboard-list': [
    ['rect', { width: '8', height: '4', x: '8', y: '2', rx: '1', ry: '1', key: 'tgr4d6' }],
    ['path', { d: 'M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2', key: '116196' }],
    ['path', { d: 'M12 11h4', key: '1jrz19' }],
    ['path', { d: 'M12 16h4', key: 'n85exb' }],
    ['path', { d: 'M8 11h.01', key: '1dfujw' }],
    ['path', { d: 'M8 16h.01', key: '18s6g9' }],
  ],
  'clipboard-minus': [
    ['rect', { width: '8', height: '4', x: '8', y: '2', rx: '1', ry: '1', key: 'tgr4d6' }],
    ['path', { d: 'M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2', key: '116196' }],
    ['path', { d: 'M9 14h6', key: '159ibu' }],
  ],
  'clipboard-paste': [
    ['path', { d: 'M12 14h8', key: 'wtagox' }],
    ['path', { d: 'M16 4h2a2 2 0 0 1 2 2v2.37', key: 'd3x6ps' }],
    ['path', { d: 'm17 17 3-3-3-3', key: 'ehe49m' }],
    ['path', { d: 'M8 4H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-.37', key: '50dpwd' }],
    ['rect', { x: '8', y: '2', width: '8', height: '4', rx: '1', key: 'ublpy' }],
  ],
  'clipboard-pen-line': [
    ['rect', { width: '8', height: '4', x: '8', y: '2', rx: '1', key: '1oijnt' }],
    ['path', { d: 'M8 4H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-.5', key: '1but9f' }],
    ['path', { d: 'M16 4h2a2 2 0 0 1 1.73 1', key: '1p8n7l' }],
    ['path', { d: 'M8 18h1', key: '13wk12' }],
    [
      'path',
      {
        d: 'M21.378 12.626a1 1 0 0 0-3.004-3.004l-4.01 4.012a2 2 0 0 0-.506.854l-.837 2.87a.5.5 0 0 0 .62.62l2.87-.837a2 2 0 0 0 .854-.506z',
        key: '2t3380',
      },
    ],
  ],
  'clipboard-pen': [
    ['path', { d: 'M16 4h2a2 2 0 0 1 2 2v2', key: 'j91f56' }],
    [
      'path',
      {
        d: 'M21.34 15.664a1 1 0 1 0-3.004-3.004l-5.01 5.012a2 2 0 0 0-.506.854l-.837 2.87a.5.5 0 0 0 .62.62l2.87-.837a2 2 0 0 0 .854-.506z',
        key: '16fuwn',
      },
    ],
    ['path', { d: 'M8 22H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2', key: '120tdm' }],
    ['rect', { x: '8', y: '2', width: '8', height: '4', rx: '1', key: 'ublpy' }],
  ],
  'clipboard-plus': [
    ['rect', { width: '8', height: '4', x: '8', y: '2', rx: '1', ry: '1', key: 'tgr4d6' }],
    ['path', { d: 'M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2', key: '116196' }],
    ['path', { d: 'M9 14h6', key: '159ibu' }],
    ['path', { d: 'M12 17v-6', key: '1y8rbf' }],
  ],
  'clipboard-type': [
    ['rect', { width: '8', height: '4', x: '8', y: '2', rx: '1', ry: '1', key: 'tgr4d6' }],
    ['path', { d: 'M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2', key: '116196' }],
    ['path', { d: 'M9 12v-1h6v1', key: 'iehl6m' }],
    ['path', { d: 'M11 17h2', key: '12w5me' }],
    ['path', { d: 'M12 11v6', key: '1bwqyc' }],
  ],
  'clipboard-x': [
    ['rect', { width: '8', height: '4', x: '8', y: '2', rx: '1', ry: '1', key: 'tgr4d6' }],
    ['path', { d: 'M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2', key: '116196' }],
    ['path', { d: 'm14.5 11.5-5 5', key: '1eaq8h' }],
    ['path', { d: 'm9.5 11.5 5 5', key: '1exjew' }],
  ],
  clipboard: [
    ['rect', { width: '8', height: '4', x: '8', y: '2', rx: '1', ry: '1', key: 'tgr4d6' }],
    ['path', { d: 'M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2', key: '116196' }],
  ],
  'clock-1': [
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
    ['path', { d: 'M12 6v6l2-4', key: 'miptyd' }],
  ],
  'clock-10': [
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
    ['path', { d: 'M12 6v6l-4-2', key: 'cedpoo' }],
  ],
  'clock-11': [
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
    ['path', { d: 'M12 6v6l-2-4', key: 'ns39ag' }],
  ],
  'clock-12': [
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
    ['path', { d: 'M12 6v6', key: '1ipuwl' }],
  ],
  'clock-2': [
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
    ['path', { d: 'M12 6v6l4-2', key: '1r2kuh' }],
  ],
  'clock-3': [
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
    ['path', { d: 'M12 6v6h4', key: '135r8i' }],
  ],
  'clock-4': [
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
    ['path', { d: 'M12 6v6l4 2', key: 'mmk7yg' }],
  ],
  'clock-5': [
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
    ['path', { d: 'M12 6v6l2 4', key: '1287s9' }],
  ],
  'clock-6': [
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
    ['path', { d: 'M12 6v10', key: 'wf7rdh' }],
  ],
  'clock-7': [
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
    ['path', { d: 'M12 6v6l-2 4', key: '1095bu' }],
  ],
  'clock-8': [
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
    ['path', { d: 'M12 6v6l-4 2', key: 'imc3wl' }],
  ],
  'clock-9': [
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
    ['path', { d: 'M12 6v6H8', key: 'u39vzm' }],
  ],
  'clock-arrow-down': [
    ['path', { d: 'M12 6v6l2.422 1.211', key: '94imp7' }],
    ['path', { d: 'm18 21-3-3', key: '1advyl' }],
    ['path', { d: 'm21 18-3 3v-6', key: '1mpimd' }],
    ['path', { d: 'M21.83 13.849a10 10 0 1 0-8.565 8.073', key: '1v4dlx' }],
  ],
  'clock-arrow-left': [
    ['path', { d: 'M12 6v6l2.229 1.114', key: '141idg' }],
    ['path', { d: 'M13.265 21.92a10 10 0 1 1 8.565-8.073', key: '2viw42' }],
    ['path', { d: 'M15 18h6', key: '3b3c90' }],
    ['path', { d: 'm18 15-3 3 3 3', key: '1vii2x' }],
  ],
  'clock-arrow-right': [
    ['path', { d: 'M12 6v6l2.422 1.211', key: '94imp7' }],
    ['path', { d: 'M13.85 21.83a10 10 0 1 1 8.07-8.566', key: '1x22al' }],
    ['path', { d: 'm18 15 3 3-3 3', key: '9jcv6f' }],
    ['path', { d: 'M21 18h-6', key: '139f0c' }],
  ],
  'clock-arrow-up': [
    ['path', { d: 'M12 6v6l2.229 1.114', key: '141idg' }],
    ['path', { d: 'M18 15v6', key: '9wciyi' }],
    ['path', { d: 'm21 18-3-3-3 3', key: 'q3l900' }],
    ['path', { d: 'M21.92 13.265a10 10 0 1 0-8.073 8.565', key: 'rdngib' }],
  ],
  'clock-check': [
    ['path', { d: 'M21.95 13a10 10 0 1 0-8.685 8.92', key: '1ujumx' }],
    ['path', { d: 'M12 6v6l4 2', key: 'mmk7yg' }],
    ['path', { d: 'm16 19 2 2 4-4', key: '1b14m6' }],
  ],
  'clock-exclamation-point': [
    ['path', { d: 'M12 6v6l4 2', key: 'mmk7yg' }],
    ['path', { d: 'M20 12v5', key: '12wsvk' }],
    ['path', { d: 'M20 21h.01', key: '1p6o6n' }],
    ['path', { d: 'M21.25 8.2A10 10 0 1 0 16 21.16', key: '17fp9f' }],
  ],
  'clock-fading': [
    ['path', { d: 'M12 2a10 10 0 0 1 7.38 16.75', key: '175t95' }],
    ['path', { d: 'M12 6v6l4 2', key: 'mmk7yg' }],
    ['path', { d: 'M2.5 8.875a10 10 0 0 0-.5 3', key: '1vce0s' }],
    ['path', { d: 'M2.83 16a10 10 0 0 0 2.43 3.4', key: 'o3fkw4' }],
    ['path', { d: 'M4.636 5.235a10 10 0 0 1 .891-.857', key: '1szpfk' }],
    ['path', { d: 'M8.644 21.42a10 10 0 0 0 7.631-.38', key: '9yhvd4' }],
  ],
  'clock-plus': [
    ['path', { d: 'M12 6v6l3.644 1.822', key: '1jmett' }],
    ['path', { d: 'M16 19h6', key: 'xwg31i' }],
    ['path', { d: 'M19 16v6', key: 'tddt3s' }],
    ['path', { d: 'M21.92 13.267a10 10 0 1 0-8.653 8.653', key: '1u0osk' }],
  ],
  clock: [
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
    ['path', { d: 'M12 6v6l4 2', key: 'mmk7yg' }],
  ],
  'closed-caption': [
    ['path', { d: 'M10 9.17a3 3 0 1 0 0 5.66', key: 'h9wayk' }],
    ['path', { d: 'M17 9.17a3 3 0 1 0 0 5.66', key: '1v6zke' }],
    ['rect', { x: '2', y: '5', width: '20', height: '14', rx: '2', key: 'qneu4z' }],
  ],
  'cloud-backup': [
    ['path', { d: 'M21 15.251A4.5 4.5 0 0 0 17.5 8h-1.79A7 7 0 1 0 3 13.607', key: 'xpoh9y' }],
    ['path', { d: 'M7 11v4h4', key: 'q9yh32' }],
    ['path', { d: 'M8 19a5 5 0 0 0 9-3 4.5 4.5 0 0 0-4.5-4.5 4.82 4.82 0 0 0-3.41 1.41L7 15', key: '1xm8iu' }],
  ],
  'cloud-check': [
    ['path', { d: 'm17 15-5.5 5.5L9 18', key: '15q87x' }],
    ['path', { d: 'M5.516 16.07A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 3.501 7.327', key: '1xtj56' }],
  ],
  'cloud-cog': [
    ['path', { d: 'm10.852 19.772-.383.924', key: 'r7sl7d' }],
    ['path', { d: 'm13.148 14.228.383-.923', key: '1d5zpm' }],
    ['path', { d: 'M13.148 19.772a3 3 0 1 0-2.296-5.544l-.383-.923', key: '1ydik7' }],
    ['path', { d: 'm13.53 20.696-.382-.924a3 3 0 1 1-2.296-5.544', key: '1m1vsf' }],
    ['path', { d: 'm14.772 15.852.923-.383', key: '660p6e' }],
    ['path', { d: 'm14.772 18.148.923.383', key: 'hrcpis' }],
    ['path', { d: 'M4.2 15.1a7 7 0 1 1 9.93-9.858A7 7 0 0 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.2', key: 'j2q98n' }],
    ['path', { d: 'm9.228 15.852-.923-.383', key: '1p9ong' }],
    ['path', { d: 'm9.228 18.148-.923.383', key: '6558rz' }],
  ],
  'cloud-download': [
    ['path', { d: 'M12 21v-8', key: '1ytod3' }],
    ['path', { d: 'M5 16.748A7 7 0 1 1 15.71 9h1.79a4.5 4.5 0 0 1 1.5 8.742', key: '1ilems' }],
    ['path', { d: 'm9 18 3 3 3-3', key: '1ne217' }],
  ],
  'cloud-drizzle': [
    ['path', { d: 'M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242', key: '1pljnt' }],
    ['path', { d: 'M8 19v1', key: '1dk2by' }],
    ['path', { d: 'M8 14v1', key: '84yxot' }],
    ['path', { d: 'M16 19v1', key: 'v220m7' }],
    ['path', { d: 'M16 14v1', key: 'g12gj6' }],
    ['path', { d: 'M12 21v1', key: 'q8vafk' }],
    ['path', { d: 'M12 16v1', key: '1mx6rx' }],
  ],
  'cloud-exclamation-point': [
    ['path', { d: 'M12 12v4', key: 'tww15h' }],
    ['path', { d: 'M12 20h.01', key: 'zekei9' }],
    ['path', { d: 'M8.128 16.949A7 7 0 1 1 15.71 8h1.79a1 1 0 0 1 0 9h-1.642', key: '1namsd' }],
  ],
  'cloud-fog': [
    ['path', { d: 'M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242', key: '1pljnt' }],
    ['path', { d: 'M16 17H7', key: 'pygtm1' }],
    ['path', { d: 'M17 21H9', key: '1u2q02' }],
  ],
  'cloud-hail': [
    ['path', { d: 'M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242', key: '1pljnt' }],
    ['path', { d: 'M16 14v2', key: 'a1is7l' }],
    ['path', { d: 'M8 14v2', key: '1e9m6t' }],
    ['path', { d: 'M16 20h.01', key: 'xwek51' }],
    ['path', { d: 'M8 20h.01', key: '1vjney' }],
    ['path', { d: 'M12 16v2', key: 'z66u1j' }],
    ['path', { d: 'M12 22h.01', key: '1urd7a' }],
  ],
  'cloud-lightning': [
    ['path', { d: 'M6 16.326A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 .5 8.973', key: '1cez44' }],
    ['path', { d: 'm13 12-3 5h4l-3 5', key: '1t22er' }],
  ],
  'cloud-moon-rain': [
    ['path', { d: 'M11 20v2', key: '174qtz' }],
    [
      'path',
      {
        d: 'M18.376 14.512a6 6 0 0 0 3.461-4.127c.148-.625-.659-.97-1.248-.714a4 4 0 0 1-5.259-5.26c.255-.589-.09-1.395-.716-1.248a6 6 0 0 0-4.594 5.36',
        key: 'zwnc1e',
      },
    ],
    ['path', { d: 'M3 20a5 5 0 1 1 8.9-4H13a3 3 0 0 1 2 5.24', key: '1qmrp3' }],
    ['path', { d: 'M7 19v2', key: '12npes' }],
  ],
  'cloud-moon': [
    ['path', { d: 'M13 16a3 3 0 0 1 0 6H7a5 5 0 1 1 4.9-6z', key: 'ie2ih4' }],
    [
      'path',
      {
        d: 'M18.376 14.512a6 6 0 0 0 3.461-4.127c.148-.625-.659-.97-1.248-.714a4 4 0 0 1-5.259-5.26c.255-.589-.09-1.395-.716-1.248a6 6 0 0 0-4.594 5.36',
        key: 'zwnc1e',
      },
    ],
  ],
  'cloud-off': [
    ['path', { d: 'M10.94 5.274A7 7 0 0 1 15.71 10h1.79a4.5 4.5 0 0 1 4.222 6.057', key: '1uxyv8' }],
    ['path', { d: 'M18.796 18.81A4.5 4.5 0 0 1 17.5 19H9A7 7 0 0 1 5.79 5.78', key: '99tcn7' }],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
  ],
  'cloud-rain-wind': [
    ['path', { d: 'M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242', key: '1pljnt' }],
    ['path', { d: 'm9.2 22 3-7', key: 'sb5f6j' }],
    ['path', { d: 'm9 13-3 7', key: '500co5' }],
    ['path', { d: 'm17 13-3 7', key: '8t2fiy' }],
  ],
  'cloud-rain': [
    ['path', { d: 'M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242', key: '1pljnt' }],
    ['path', { d: 'M16 14v6', key: '1j4efv' }],
    ['path', { d: 'M8 14v6', key: '17c4r9' }],
    ['path', { d: 'M12 16v6', key: 'c8a4gj' }],
  ],
  'cloud-snow': [
    ['path', { d: 'M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242', key: '1pljnt' }],
    ['path', { d: 'M8 15h.01', key: 'a7atzg' }],
    ['path', { d: 'M8 19h.01', key: 'puxtts' }],
    ['path', { d: 'M12 17h.01', key: 'p32p05' }],
    ['path', { d: 'M12 21h.01', key: 'h35vbk' }],
    ['path', { d: 'M16 15h.01', key: 'rnfrdf' }],
    ['path', { d: 'M16 19h.01', key: '1vcnzz' }],
  ],
  'cloud-sun-rain': [
    ['path', { d: 'M12 2v2', key: 'tus03m' }],
    ['path', { d: 'm4.93 4.93 1.41 1.41', key: '149t6j' }],
    ['path', { d: 'M20 12h2', key: '1q8mjw' }],
    ['path', { d: 'm19.07 4.93-1.41 1.41', key: '1shlcs' }],
    ['path', { d: 'M15.947 12.65a4 4 0 0 0-5.925-4.128', key: 'dpwdj0' }],
    ['path', { d: 'M3 20a5 5 0 1 1 8.9-4H13a3 3 0 0 1 2 5.24', key: '1qmrp3' }],
    ['path', { d: 'M11 20v2', key: '174qtz' }],
    ['path', { d: 'M7 19v2', key: '12npes' }],
  ],
  'cloud-sun': [
    ['path', { d: 'M12 2v2', key: 'tus03m' }],
    ['path', { d: 'm4.93 4.93 1.41 1.41', key: '149t6j' }],
    ['path', { d: 'M20 12h2', key: '1q8mjw' }],
    ['path', { d: 'm19.07 4.93-1.41 1.41', key: '1shlcs' }],
    ['path', { d: 'M15.947 12.65a4 4 0 0 0-5.925-4.128', key: 'dpwdj0' }],
    ['path', { d: 'M13 22H7a5 5 0 1 1 4.9-6H13a3 3 0 0 1 0 6', key: '13v94r' }],
  ],
  'cloud-sync': [
    ['path', { d: 'm17 18-1.535 1.605a5 5 0 0 1-8-1.5', key: 'adpv5j' }],
    ['path', { d: 'M17 22v-4h-4', key: 'ex1ofj' }],
    ['path', { d: 'M20.996 15.251A4.5 4.5 0 0 0 17.495 8h-1.79a7 7 0 1 0-12.709 5.607', key: 'ziqt14' }],
    ['path', { d: 'M7 10v4h4', key: '1j6gx1' }],
    ['path', { d: 'm7 14 1.535-1.605a5 5 0 0 1 8 1.5', key: '19q5h7' }],
  ],
  'cloud-upload': [
    ['path', { d: 'M12 13v8', key: '1l5pq0' }],
    ['path', { d: 'M5 16.75A7 7 0 1 1 15.71 9h1.79a4.5 4.5 0 0 1 1.5 8.742', key: 'dxddm1' }],
    ['path', { d: 'm9 16 3-3 3 3', key: '1idcnm' }],
  ],
  cloud: [['path', { d: 'M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9', key: '1dankx' }]],
  cloudy: [
    ['path', { d: 'M17.5 12a1 1 0 1 1 0 9H9.006a7 7 0 1 1 6.702-9z', key: '44yre2' }],
    ['path', { d: 'M21.832 9A3 3 0 0 0 19 7h-2.207a5.5 5.5 0 0 0-10.72.61', key: 'leugyv' }],
  ],
  clover: [
    ['path', { d: 'M16.17 7.83 2 22', key: 't58vo8' }],
    [
      'path',
      {
        d: 'M4.02 12a2.827 2.827 0 1 1 3.81-4.17A2.827 2.827 0 1 1 12 4.02a2.827 2.827 0 1 1 4.17 3.81A2.827 2.827 0 1 1 19.98 12a2.827 2.827 0 1 1-3.81 4.17A2.827 2.827 0 1 1 12 19.98a2.827 2.827 0 1 1-4.17-3.81A1 1 0 1 1 4 12',
        key: '17k36q',
      },
    ],
    ['path', { d: 'm7.83 7.83 8.34 8.34', key: '1d7sxk' }],
  ],
  club: [
    ['path', { d: 'M17.28 9.05a5.5 5.5 0 1 0-10.56 0A5.5 5.5 0 1 0 12 17.66a5.5 5.5 0 1 0 5.28-8.6Z', key: '27yuqz' }],
    ['path', { d: 'M12 17.66V22', key: '10b66t' }],
  ],
  'code-xml': [
    ['path', { d: 'm18 16 4-4-4-4', key: '1inbqp' }],
    ['path', { d: 'm6 8-4 4 4 4', key: '15zrgr' }],
    ['path', { d: 'm14.5 4-5 16', key: 'e7oirm' }],
  ],
  code: [
    ['path', { d: 'm16 18 6-6-6-6', key: 'eg8j8' }],
    ['path', { d: 'm8 6-6 6 6 6', key: 'ppft3o' }],
  ],
  coffee: [
    ['path', { d: 'M10 2v2', key: '7u0qdc' }],
    ['path', { d: 'M14 2v2', key: '6buw04' }],
    [
      'path',
      { d: 'M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1', key: 'pwadti' },
    ],
    ['path', { d: 'M6 2v2', key: 'colzsn' }],
  ],
  cog: [
    ['path', { d: 'M11 10.27 7 3.34', key: '16pf9h' }],
    ['path', { d: 'm11 13.73-4 6.93', key: '794ttg' }],
    ['path', { d: 'M12 22v-2', key: '1osdcq' }],
    ['path', { d: 'M12 2v2', key: 'tus03m' }],
    ['path', { d: 'M14 12h8', key: '4f43i9' }],
    ['path', { d: 'm17 20.66-1-1.73', key: 'eq3orb' }],
    ['path', { d: 'm17 3.34-1 1.73', key: '2wel8s' }],
    ['path', { d: 'M2 12h2', key: '1t8f8n' }],
    ['path', { d: 'm20.66 17-1.73-1', key: 'sg0v6f' }],
    ['path', { d: 'm20.66 7-1.73 1', key: '1ow05n' }],
    ['path', { d: 'm3.34 17 1.73-1', key: 'nuk764' }],
    ['path', { d: 'm3.34 7 1.73 1', key: '1ulond' }],
    ['circle', { cx: '12', cy: '12', r: '2', key: '1c9p78' }],
    ['circle', { cx: '12', cy: '12', r: '8', key: '46899m' }],
  ],
  coins: [
    ['path', { d: 'M13.744 17.736a6 6 0 1 1-7.48-7.48', key: 'bq4yh3' }],
    ['path', { d: 'M15 6h1v4', key: '11y1tn' }],
    ['path', { d: 'm6.134 14.768.866-.5 2 3.464', key: '17snzx' }],
    ['circle', { cx: '16', cy: '8', r: '6', key: '14bfc9' }],
  ],
  'columns-2-plus-left': [
    ['path', { d: 'M12 3v18', key: '108xh3' }],
    ['path', { d: 'M3 5.536V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-.535', key: 'vdl0ll' }],
    ['path', { d: 'M5 15V9', key: 'sndbux' }],
    ['path', { d: 'M8 12H2', key: '1jqql6' }],
  ],
  'columns-2-plus-right': [
    ['path', { d: 'M12 3v18', key: '108xh3' }],
    ['path', { d: 'M16 12h6', key: '15xry1' }],
    ['path', { d: 'M19 15V9', key: '1hci5f' }],
    ['path', { d: 'M21 5.536V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-.535', key: 'sr4ubd' }],
  ],
  'columns-2': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['path', { d: 'M12 3v18', key: '108xh3' }],
  ],
  'columns-3-cog': [
    ['path', { d: 'M10.6 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v5.6', key: '11wbi7' }],
    ['path', { d: 'm14.305 19.53.923-.382', key: '3m78fa' }],
    ['path', { d: 'M15 3v7.6', key: 'mv9izd' }],
    ['path', { d: 'm15.229 16.852-.924-.383', key: 'qpfz85' }],
    ['path', { d: 'm16.852 15.228-.383-.923', key: '5xggr7' }],
    ['path', { d: 'm16.852 20.772-.383.924', key: 'dpfhf9' }],
    ['path', { d: 'm19.148 15.228.383-.923', key: '1reyyz' }],
    ['path', { d: 'm19.53 21.696-.382-.924', key: '1goivc' }],
    ['path', { d: 'm20.773 16.852.922-.383', key: '59dfo2' }],
    ['path', { d: 'm20.773 19.148.922.383', key: '1lk755' }],
    ['path', { d: 'M9 3v18', key: 'fh3hqa' }],
    ['circle', { cx: '18', cy: '18', r: '3', key: '1xkwt0' }],
  ],
  'columns-3': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['path', { d: 'M9 3v18', key: 'fh3hqa' }],
    ['path', { d: 'M15 3v18', key: '14nvp0' }],
  ],
  'columns-4': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['path', { d: 'M7.5 3v18', key: 'w0wo6v' }],
    ['path', { d: 'M12 3v18', key: '108xh3' }],
    ['path', { d: 'M16.5 3v18', key: '10tjh1' }],
  ],
  combine: [
    ['path', { d: 'M14 3a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1', key: '1l7d7l' }],
    ['path', { d: 'M19 3a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1', key: '9955pe' }],
    ['path', { d: 'm7 15 3 3', key: '4hkfgk' }],
    ['path', { d: 'm7 21 3-3H5a2 2 0 0 1-2-2v-2', key: '1xljwe' }],
    ['rect', { x: '14', y: '14', width: '7', height: '7', rx: '1', key: '1cdgtw' }],
    ['rect', { x: '3', y: '3', width: '7', height: '7', rx: '1', key: 'zi3rio' }],
  ],
  command: [['path', { d: 'M15 6v12a3 3 0 1 0 3-3H6a3 3 0 1 0 3 3V6a3 3 0 1 0-3 3h12a3 3 0 1 0-3-3', key: '11bfej' }]],
  compass: [
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
    [
      'path',
      {
        d: 'm16.24 7.76-1.804 5.411a2 2 0 0 1-1.265 1.265L7.76 16.24l1.804-5.411a2 2 0 0 1 1.265-1.265z',
        key: '9ktpf1',
      },
    ],
  ],
  component: [
    [
      'path',
      {
        d: 'M15.536 11.293a1 1 0 0 0 0 1.414l2.376 2.377a1 1 0 0 0 1.414 0l2.377-2.377a1 1 0 0 0 0-1.414l-2.377-2.377a1 1 0 0 0-1.414 0z',
        key: '1uwlt4',
      },
    ],
    [
      'path',
      {
        d: 'M2.297 11.293a1 1 0 0 0 0 1.414l2.377 2.377a1 1 0 0 0 1.414 0l2.377-2.377a1 1 0 0 0 0-1.414L6.088 8.916a1 1 0 0 0-1.414 0z',
        key: '10291m',
      },
    ],
    [
      'path',
      {
        d: 'M8.916 17.912a1 1 0 0 0 0 1.415l2.377 2.376a1 1 0 0 0 1.414 0l2.377-2.376a1 1 0 0 0 0-1.415l-2.377-2.376a1 1 0 0 0-1.414 0z',
        key: '1tqoq1',
      },
    ],
    [
      'path',
      {
        d: 'M8.916 4.674a1 1 0 0 0 0 1.414l2.377 2.376a1 1 0 0 0 1.414 0l2.377-2.376a1 1 0 0 0 0-1.414l-2.377-2.377a1 1 0 0 0-1.414 0z',
        key: '1x6lto',
      },
    ],
  ],
  computer: [
    ['path', { d: 'M12 18h6', key: 'aqd8w3' }],
    ['path', { d: 'M6 18h.01', key: 'uhywen' }],
    ['path', { d: 'M8 6h1', key: 'tn6mkg' }],
    ['rect', { x: '2', y: '14', width: '20', height: '8', rx: '2', key: 'rlpjsu' }],
    ['rect', { x: '4', y: '2', width: '16', height: '12', rx: '2', key: 'fhup8x' }],
  ],
  'concierge-bell': [
    ['path', { d: 'M3 20a1 1 0 0 1-1-1v-1a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v1a1 1 0 0 1-1 1Z', key: '1pvr1r' }],
    ['path', { d: 'M20 16a8 8 0 1 0-16 0', key: '1pa543' }],
    ['path', { d: 'M12 4v4', key: '1bq03y' }],
    ['path', { d: 'M10 4h4', key: '1xpv9s' }],
  ],
  cone: [
    ['path', { d: 'm20.9 18.55-8-15.98a1 1 0 0 0-1.8 0l-8 15.98', key: '53pte7' }],
    ['ellipse', { cx: '12', cy: '19', rx: '9', ry: '3', key: '1ji25f' }],
  ],
  construction: [
    ['rect', { x: '2', y: '6', width: '20', height: '8', rx: '1', key: '1estib' }],
    ['path', { d: 'M17 14v7', key: '7m2elx' }],
    ['path', { d: 'M7 14v7', key: '1cm7wv' }],
    ['path', { d: 'M17 3v3', key: '1v4jwn' }],
    ['path', { d: 'M7 3v3', key: '7o6guu' }],
    ['path', { d: 'M10 14 2.3 6.3', key: '1023jk' }],
    ['path', { d: 'm14 6 7.7 7.7', key: '1s8pl2' }],
    ['path', { d: 'm8 6 8 8', key: 'hl96qh' }],
  ],
  'contact-round': [
    ['path', { d: 'M16 2v2', key: 'scm5qe' }],
    ['path', { d: 'M17.915 21a6 6 0 1 0-12 0', key: '1roy8b' }],
    ['path', { d: 'M8 2v2', key: 'pbkmx' }],
    ['circle', { cx: '12', cy: '11', r: '4', key: '1gt34v' }],
    ['rect', { x: '3', y: '3', width: '18', height: '18', rx: '2', key: 'h1oib' }],
  ],
  contact: [
    ['path', { d: 'M16 2v2', key: 'scm5qe' }],
    ['path', { d: 'M7 21v-2a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v2', key: '1m6ac2' }],
    ['path', { d: 'M8 2v2', key: 'pbkmx' }],
    ['circle', { cx: '12', cy: '10', r: '3', key: 'ilqhr7' }],
    ['rect', { x: '3', y: '3', width: '18', height: '18', rx: '2', key: 'h1oib' }],
  ],
  container: [
    [
      'path',
      {
        d: 'M22 7.7c0-.6-.4-1.2-.8-1.5l-6.3-3.9a1.72 1.72 0 0 0-1.7 0l-10.3 6c-.5.2-.9.8-.9 1.4v6.6c0 .5.4 1.2.8 1.5l6.3 3.9a1.72 1.72 0 0 0 1.7 0l10.3-6c.5-.3.9-1 .9-1.5Z',
        key: '1t2lqe',
      },
    ],
    ['path', { d: 'M10 21.9V14L2.1 9.1', key: 'o7czzq' }],
    ['path', { d: 'm10 14 11.9-6.9', key: 'zm5e20' }],
    ['path', { d: 'M14 19.8v-8.1', key: '159ecu' }],
    ['path', { d: 'M18 17.5V9.4', key: '11uown' }],
  ],
  contrast: [
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
    ['path', { d: 'M12 18a6 6 0 0 0 0-12z', key: '1xx9iq' }],
  ],
  cookie: [
    ['path', { d: 'M11 17h.01', key: 'dukryu' }],
    [
      'path',
      {
        d: 'M11.496 2c.324-.016.558.292.529.615a4 4 0 0 0 4.235 4.368.713.713 0 0 1 .758.757 4 4 0 0 0 4.366 4.237c.323-.03.63.204.614.527a10 10 0 0 1-2.915 6.566A1 1 0 1 1 4.93 4.918 10 10 0 0 1 11.496 2',
        key: '1dpyb0',
      },
    ],
    ['path', { d: 'M12 12h.01', key: '1mp3jc' }],
    ['path', { d: 'M16 16h.01', key: '1f9h7w' }],
    ['path', { d: 'M16 3h.01', key: 'll0zb8' }],
    ['path', { d: 'M21 4h.01', key: 'uw58yv' }],
    ['path', { d: 'M21 8h.01', key: '17axm7' }],
    ['path', { d: 'M7 14h.01', key: '1qa3f1' }],
    ['path', { d: 'M9 8h.01', key: '1jwowd' }],
  ],
  'cooking-pot': [
    ['path', { d: 'M2 12h20', key: '9i4pu4' }],
    ['path', { d: 'M20 12v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8', key: 'u0tga0' }],
    ['path', { d: 'm4 8 16-4', key: '16g0ng' }],
    ['path', { d: 'm8.86 6.78-.45-1.81a2 2 0 0 1 1.45-2.43l1.94-.48a2 2 0 0 1 2.43 1.46l.45 1.8', key: '12cejc' }],
  ],
  'copy-check': [
    ['path', { d: 'm12 15 2 2 4-4', key: '2c609p' }],
    ['rect', { width: '14', height: '14', x: '8', y: '8', rx: '2', ry: '2', key: '17jyea' }],
    ['path', { d: 'M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2', key: 'zix9uf' }],
  ],
  'copy-minus': [
    ['line', { x1: '12', x2: '18', y1: '15', y2: '15', key: '1nscbv' }],
    ['rect', { width: '14', height: '14', x: '8', y: '8', rx: '2', ry: '2', key: '17jyea' }],
    ['path', { d: 'M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2', key: 'zix9uf' }],
  ],
  'copy-plus': [
    ['line', { x1: '15', x2: '15', y1: '12', y2: '18', key: '1p7wdc' }],
    ['line', { x1: '12', x2: '18', y1: '15', y2: '15', key: '1nscbv' }],
    ['rect', { width: '14', height: '14', x: '8', y: '8', rx: '2', ry: '2', key: '17jyea' }],
    ['path', { d: 'M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2', key: 'zix9uf' }],
  ],
  'copy-slash': [
    ['line', { x1: '12', x2: '18', y1: '18', y2: '12', key: 'ebkxgr' }],
    ['rect', { width: '14', height: '14', x: '8', y: '8', rx: '2', ry: '2', key: '17jyea' }],
    ['path', { d: 'M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2', key: 'zix9uf' }],
  ],
  'copy-x': [
    ['path', { d: 'M4 16a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2', key: '1qd6ae' }],
    ['rect', { x: '8', y: '8', width: '14', height: '14', rx: '2', key: '1an92s' }],
    ['path', { d: 'm12.5 12.5 5 5', key: '1simgt' }],
    ['path', { d: 'm12.5 17.5 5-5', key: 'pc59mn' }],
  ],
  copy: [
    ['rect', { width: '14', height: '14', x: '8', y: '8', rx: '2', ry: '2', key: '17jyea' }],
    ['path', { d: 'M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2', key: 'zix9uf' }],
  ],
  copyleft: [
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
    ['path', { d: 'M9.17 14.83a4 4 0 1 0 0-5.66', key: '1sveal' }],
  ],
  'corner-down-left': [
    ['path', { d: 'M20 4v7a4 4 0 0 1-4 4H4', key: '6o5b7l' }],
    ['path', { d: 'm9 10-5 5 5 5', key: '1kshq7' }],
  ],
  'corner-down-right': [
    ['path', { d: 'm15 10 5 5-5 5', key: 'qqa56n' }],
    ['path', { d: 'M4 4v7a4 4 0 0 0 4 4h12', key: 'z08zvw' }],
  ],
  'corner-left-down': [
    ['path', { d: 'm14 15-5 5-5-5', key: '1eia93' }],
    ['path', { d: 'M20 4h-7a4 4 0 0 0-4 4v12', key: 'nbpdq2' }],
  ],
  'corner-left-up': [
    ['path', { d: 'M14 9 9 4 4 9', key: '1af5af' }],
    ['path', { d: 'M20 20h-7a4 4 0 0 1-4-4V4', key: '1blwi3' }],
  ],
  'corner-right-down': [
    ['path', { d: 'm10 15 5 5 5-5', key: '1hpjnr' }],
    ['path', { d: 'M4 4h7a4 4 0 0 1 4 4v12', key: 'wcbgct' }],
  ],
  'corner-right-up': [
    ['path', { d: 'm10 9 5-5 5 5', key: '9ctzwi' }],
    ['path', { d: 'M4 20h7a4 4 0 0 0 4-4V4', key: '1plgdj' }],
  ],
  'corner-up-left': [
    ['path', { d: 'M20 20v-7a4 4 0 0 0-4-4H4', key: '1nkjon' }],
    ['path', { d: 'M9 14 4 9l5-5', key: '102s5s' }],
  ],
  'corner-up-right': [
    ['path', { d: 'm15 14 5-5-5-5', key: '12vg1m' }],
    ['path', { d: 'M4 20v-7a4 4 0 0 1 4-4h12', key: '1lu4f8' }],
  ],
  'cpu-ai': [
    ['path', { d: 'M12 20v2', key: '1lh1kg' }],
    ['path', { d: 'M12 2v2', key: 'tus03m' }],
    ['path', { d: 'M16 9v6', key: '1arpx1' }],
    ['path', { d: 'M17 20v2', key: '1rnc9c' }],
    ['path', { d: 'M17 2v2', key: '11trls' }],
    ['path', { d: 'M2 12h2', key: '1t8f8n' }],
    ['path', { d: 'M2 17h2', key: '7oei6x' }],
    ['path', { d: 'M2 7h2', key: 'asdhe0' }],
    ['path', { d: 'M20 12h2', key: '1q8mjw' }],
    ['path', { d: 'M20 17h2', key: '1fpfkl' }],
    ['path', { d: 'M20 7h2', key: '1o8tra' }],
    ['path', { d: 'M7 20v2', key: '4gnj0m' }],
    ['path', { d: 'M7 2v2', key: '1i4yhu' }],
    ['path', { d: 'M8 13h4', key: 'mvy7dd' }],
    ['path', { d: 'M8 15v-4a2 2 0 0 1 4 0v4', key: '1h3dsk' }],
    ['rect', { x: '4', y: '4', width: '16', height: '16', rx: '2', key: '1vbyd7' }],
  ],
  cpu: [
    ['path', { d: 'M12 20v2', key: '1lh1kg' }],
    ['path', { d: 'M12 2v2', key: 'tus03m' }],
    ['path', { d: 'M17 20v2', key: '1rnc9c' }],
    ['path', { d: 'M17 2v2', key: '11trls' }],
    ['path', { d: 'M2 12h2', key: '1t8f8n' }],
    ['path', { d: 'M2 17h2', key: '7oei6x' }],
    ['path', { d: 'M2 7h2', key: 'asdhe0' }],
    ['path', { d: 'M20 12h2', key: '1q8mjw' }],
    ['path', { d: 'M20 17h2', key: '1fpfkl' }],
    ['path', { d: 'M20 7h2', key: '1o8tra' }],
    ['path', { d: 'M7 20v2', key: '4gnj0m' }],
    ['path', { d: 'M7 2v2', key: '1i4yhu' }],
    ['rect', { x: '4', y: '4', width: '16', height: '16', rx: '2', key: '1vbyd7' }],
    ['rect', { x: '8', y: '8', width: '8', height: '8', rx: '1', key: 'z9xiuo' }],
  ],
  'creative-commons': [
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
    ['path', { d: 'M10 9.3a2.8 2.8 0 0 0-3.5 1 3.1 3.1 0 0 0 0 3.4 2.7 2.7 0 0 0 3.5 1', key: '1ss3eq' }],
    ['path', { d: 'M17 9.3a2.8 2.8 0 0 0-3.5 1 3.1 3.1 0 0 0 0 3.4 2.7 2.7 0 0 0 3.5 1', key: '1od56t' }],
  ],
  'credit-card-check': [
    ['path', { d: 'M12.5 19H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v4', key: '1jxfxo' }],
    ['path', { d: 'M2 10h20', key: '1ir3d8' }],
    ['path', { d: 'M6 14h2', key: 'mk7k0u' }],
    ['path', { d: 'm16 17 2 2 4-4', key: 'uh5qu3' }],
  ],
  'credit-card-minus': [
    ['path', { d: 'M22 13V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h8.536', key: 'prl8jx' }],
    ['path', { d: 'M22 10H2', key: 'jawrgs' }],
    ['path', { d: 'M6 14h2', key: 'mk7k0u' }],
    ['path', { d: 'M16 17h6', key: '1ook5g' }],
  ],
  'credit-card-plus': [
    ['path', { d: 'M22 11.354V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h8.536', key: '1a0or8' }],
    ['path', { d: 'M22 10H2', key: 'jawrgs' }],
    ['path', { d: 'M6 14h2', key: 'mk7k0u' }],
    ['path', { d: 'M16 17h6', key: '1ook5g' }],
    ['path', { d: 'M19 14v6', key: '1ckrd5' }],
  ],
  'credit-card-reader': [
    ['path', { d: 'M15 16v1', key: '11t5ze' }],
    [
      'path',
      {
        d: 'M16.963 7.734A1 1 0 0 0 15.999 7H8.003a1 1 0 0 0-.964.734L4.073 18.467A2 2 0 0 0 6 21h12a2 2 0 0 0 1.927-2.532z',
        key: '1g3719',
      },
    ],
    ['path', { d: 'M2.678 8.5A2 2 0 0 1 2 7V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v2a2 2 0 0 1-.676 1.499', key: '17wccw' }],
    ['path', { d: 'm9 21 2-14', key: '1em7wr' }],
  ],
  'credit-card-x': [
    ['path', { d: 'M12.5 19H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v3.5', key: '1m3zb8' }],
    ['path', { d: 'M2 10h20', key: '1ir3d8' }],
    ['path', { d: 'M6 14h2', key: 'mk7k0u' }],
    ['path', { d: 'm16.5 14.5 5 5', key: 'ozpm51' }],
    ['path', { d: 'm21.5 14.5-5 5', key: '1bnlip' }],
  ],
  'credit-card': [
    ['rect', { width: '20', height: '14', x: '2', y: '5', rx: '2', key: 'ynyp8z' }],
    ['line', { x1: '2', x2: '22', y1: '10', y2: '10', key: '1b3vmo' }],
    ['path', { d: 'M6 14h2', key: 'mk7k0u' }],
  ],
  croissant: [
    ['path', { d: 'M10.2 18H4.774a1.5 1.5 0 0 1-1.352-.97 11 11 0 0 1 .132-6.487', key: '14kkz9' }],
    ['path', { d: 'M18 10.2V4.774a1.5 1.5 0 0 0-.97-1.352 11 11 0 0 0-6.486.132', key: '1g7v07' }],
    ['path', { d: 'M18 5a4 3 0 0 1 4 3 2 2 0 0 1-2 2 10 10 0 0 0-5.139 1.42', key: 'ratg6b' }],
    ['path', { d: 'M5 18a3 4 0 0 0 3 4 2 2 0 0 0 2-2 10 10 0 0 1 1.42-5.14', key: '4454f0' }],
    [
      'path',
      {
        d: 'M8.709 2.554a10 10 0 0 0-6.155 6.155 1.5 1.5 0 0 0 .676 1.626l9.807 5.42a2 2 0 0 0 2.718-2.718l-5.42-9.807a1.5 1.5 0 0 0-1.626-.676',
        key: 'qmemie',
      },
    ],
  ],
  crop: [
    ['path', { d: 'M6 2v14a2 2 0 0 0 2 2h14', key: 'ron5a4' }],
    ['path', { d: 'M18 22V8a2 2 0 0 0-2-2H2', key: '7s9ehn' }],
  ],
  cross: [
    [
      'path',
      {
        d: 'M4 9a2 2 0 0 0-2 2v2a2 2 0 0 0 2 2h4a1 1 0 0 1 1 1v4a2 2 0 0 0 2 2h2a2 2 0 0 0 2-2v-4a1 1 0 0 1 1-1h4a2 2 0 0 0 2-2v-2a2 2 0 0 0-2-2h-4a1 1 0 0 1-1-1V4a2 2 0 0 0-2-2h-2a2 2 0 0 0-2 2v4a1 1 0 0 1-1 1z',
        key: '1xbrqy',
      },
    ],
  ],
  crosshair: [
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
    ['line', { x1: '22', x2: '18', y1: '12', y2: '12', key: 'l9bcsi' }],
    ['line', { x1: '6', x2: '2', y1: '12', y2: '12', key: '13hhkx' }],
    ['line', { x1: '12', x2: '12', y1: '6', y2: '2', key: '10w3f3' }],
    ['line', { x1: '12', x2: '12', y1: '22', y2: '18', key: '15g9kq' }],
  ],
  crown: [
    [
      'path',
      {
        d: 'M11.562 3.266a.5.5 0 0 1 .876 0L15.39 8.87a1 1 0 0 0 1.516.294L21.183 5.5a.5.5 0 0 1 .798.519l-2.834 10.246a1 1 0 0 1-.956.734H5.81a1 1 0 0 1-.957-.734L2.02 6.02a.5.5 0 0 1 .798-.519l4.276 3.664a1 1 0 0 0 1.516-.294z',
        key: '1vdc57',
      },
    ],
    ['path', { d: 'M5 21h14', key: '11awu3' }],
  ],
  cuboid: [
    ['path', { d: 'M10 22v-8', key: '1f8443' }],
    ['path', { d: 'M2.336 8.89 10 14l11.715-7.029', key: '1qnufy' }],
    [
      'path',
      {
        d: 'M22 14a2 2 0 0 1-.971 1.715l-10 6a2 2 0 0 1-2.138-.05l-6-4A2 2 0 0 1 2 16v-6a2 2 0 0 1 .971-1.715l10-6a2 2 0 0 1 2.138.05l6 4A2 2 0 0 1 22 8z',
        key: '670npk',
      },
    ],
  ],
  'cup-soda': [
    ['path', { d: 'm6 8 1.75 12.28a2 2 0 0 0 2 1.72h4.54a2 2 0 0 0 2-1.72L18 8', key: '8166m8' }],
    ['path', { d: 'M5 8h14', key: 'pcz4l3' }],
    ['path', { d: 'M7 15a6.47 6.47 0 0 1 5 0 6.47 6.47 0 0 0 5 0', key: 'yjz344' }],
    ['path', { d: 'm12 8 1-6h2', key: '3ybfa4' }],
  ],
  cupcake: [
    ['path', { d: 'M12 22v-9', key: 'x3hkom' }],
    ['path', { d: 'M14 4h1a3 3 0 0 1 3 3l-.004.125A4 4 0 0 1 21 11v2', key: 'm092gr' }],
    ['path', { d: 'm15.5 22 1.5-9', key: 'p3wz2u' }],
    [
      'path',
      {
        d: 'M21 13a1 1 0 0 1 .919 1.394l-2.74 6.394A2 2 0 0 1 17.34 22H6.659a2 2 0 0 1-1.838-1.212l-2.74-6.394A1 1 0 0 1 3 13z',
        key: 'z6ztqh',
      },
    ],
    ['path', { d: 'M3 13v-2a4 4 0 0 1 3.003-3.875L6 7a3 3 0 0 1 3-3h1', key: 'xdwdci' }],
    ['path', { d: 'M8.5 22 7 13', key: '1l6g57' }],
    ['circle', { cx: '12', cy: '4', r: '2', key: 'muu5ef' }],
  ],
  currency: [
    ['circle', { cx: '12', cy: '12', r: '8', key: '46899m' }],
    ['line', { x1: '3', x2: '6', y1: '3', y2: '6', key: '1jkytn' }],
    ['line', { x1: '21', x2: '18', y1: '3', y2: '6', key: '14zfjt' }],
    ['line', { x1: '3', x2: '6', y1: '21', y2: '18', key: 'iusuec' }],
    ['line', { x1: '21', x2: '18', y1: '21', y2: '18', key: 'yj2dd7' }],
  ],
  cylinder: [
    ['ellipse', { cx: '12', cy: '5', rx: '9', ry: '3', key: 'msslwz' }],
    ['path', { d: 'M3 5v14a9 3 0 0 0 18 0V5', key: 'aqi0yr' }],
  ],
  dam: [
    ['path', { d: 'M11 11.31c1.17.56 1.54 1.69 3.5 1.69 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1', key: '157kva' }],
    ['path', { d: 'M11.75 18c.35.5 1.45 1 2.75 1 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1', key: 'd7q6m6' }],
    ['path', { d: 'M2 10h4', key: 'l0bgd4' }],
    ['path', { d: 'M2 14h4', key: '1gsvsf' }],
    ['path', { d: 'M2 18h4', key: '1bu2t1' }],
    ['path', { d: 'M2 6h4', key: 'aawbzj' }],
    ['path', { d: 'M7 3a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h4a1 1 0 0 0 1-1L10 4a1 1 0 0 0-1-1z', key: 'pr6s65' }],
  ],
  'database-arrow-down': [
    ['path', { d: 'm16 19 3 3 3-3', key: '1ibux0' }],
    ['path', { d: 'M19 16v6', key: 'tddt3s' }],
    ['path', { d: 'M21 12.536V5', key: 'zeza6i' }],
    ['path', { d: 'M3 12a9 3 0 0 0 12.182 2.806', key: '1801gf' }],
    ['path', { d: 'M3 5v14a9 3 0 0 0 10.318 2.968', key: '14hrgi' }],
    ['ellipse', { cx: '12', cy: '5', rx: '9', ry: '3', key: 'msslwz' }],
  ],
  'database-arrow-up': [
    ['path', { d: 'M19 22v-6', key: 'qhmiwi' }],
    ['path', { d: 'M21 12.536V5', key: 'zeza6i' }],
    ['path', { d: 'm22 19-3-3-3 3', key: 'rn6bg2' }],
    ['path', { d: 'M3 12a9 3 0 0 0 11.457 2.886', key: '7ybg3y' }],
    ['path', { d: 'M3 5v14a9 3 0 0 0 10.318 2.968', key: '14hrgi' }],
    ['ellipse', { cx: '12', cy: '5', rx: '9', ry: '3', key: 'msslwz' }],
  ],
  'database-backup': [
    ['ellipse', { cx: '12', cy: '5', rx: '9', ry: '3', key: 'msslwz' }],
    ['path', { d: 'M3 12a9 3 0 0 0 5 2.69', key: '1ui2ym' }],
    ['path', { d: 'M21 9.3V5', key: '6k6cib' }],
    ['path', { d: 'M3 5v14a9 3 0 0 0 6.47 2.88', key: 'i62tjy' }],
    ['path', { d: 'M12 12v4h4', key: '1bxaet' }],
    ['path', { d: 'M13 20a5 5 0 0 0 9-3 4.5 4.5 0 0 0-4.5-4.5c-1.33 0-2.54.54-3.41 1.41L12 16', key: '1f4ei9' }],
  ],
  'database-check': [
    ['path', { d: 'm16 19 2 2 4-4', key: '1b14m6' }],
    ['path', { d: 'M21 13.127V5', key: '59o5vz' }],
    ['path', { d: 'M3 12a9 3 0 0 0 18 0', key: '115u2b' }],
    ['path', { d: 'M3 5v14a9 3 0 0 0 10.318 2.968', key: '14hrgi' }],
    ['ellipse', { cx: '12', cy: '5', rx: '9', ry: '3', key: 'msslwz' }],
  ],
  'database-cog': [
    ['path', { d: 'm14.305 19.53.923-.382', key: '3m78fa' }],
    ['path', { d: 'm15.228 16.852-.923-.383', key: 'npixar' }],
    ['path', { d: 'm16.852 15.228-.383-.923', key: '5xggr7' }],
    ['path', { d: 'm16.852 20.772-.383.924', key: 'dpfhf9' }],
    ['path', { d: 'm19.148 15.228.383-.923', key: '1reyyz' }],
    ['path', { d: 'm19.53 21.696-.382-.924', key: '1goivc' }],
    ['path', { d: 'm20.772 16.852.924-.383', key: 'htqkph' }],
    ['path', { d: 'm20.772 19.148.924.383', key: '9w9pjp' }],
    ['path', { d: 'M21 10.5V5', key: '177532' }],
    ['path', { d: 'M3 12a9 3 0 0 0 7.599 2.963', key: '1asfn4' }],
    ['path', { d: 'M3 5v14a9 3 0 0 0 8.148 2.987', key: 'ppu9tk' }],
    ['circle', { cx: '18', cy: '18', r: '3', key: '1xkwt0' }],
    ['ellipse', { cx: '12', cy: '5', rx: '9', ry: '3', key: 'msslwz' }],
  ],
  'database-minus': [
    ['path', { d: 'M21 15V5', key: '1lbg5w' }],
    ['path', { d: 'M22 19h-6', key: 'vcuq98' }],
    ['path', { d: 'M3 12a9 3 0 0 0 18 0', key: '115u2b' }],
    ['path', { d: 'M3 5v14a9 3 0 0 0 10.318 2.968', key: '14hrgi' }],
    ['ellipse', { cx: '12', cy: '5', rx: '9', ry: '3', key: 'msslwz' }],
  ],
  'database-plus': [
    ['path', { d: 'M19 16v6', key: 'tddt3s' }],
    ['path', { d: 'M21 12.536V5', key: 'zeza6i' }],
    ['path', { d: 'M22 19h-6', key: 'vcuq98' }],
    ['path', { d: 'M3 12a9 3 0 0 0 12.182 2.806', key: '1801gf' }],
    ['path', { d: 'M3 5v14a9 3 0 0 0 10.318 2.968', key: '14hrgi' }],
    ['ellipse', { cx: '12', cy: '5', rx: '9', ry: '3', key: 'msslwz' }],
  ],
  'database-search': [
    ['path', { d: 'M21 11.693V5', key: '175m1t' }],
    ['path', { d: 'm22 22-1.875-1.875', key: '13zax7' }],
    ['path', { d: 'M3 12a9 3 0 0 0 8.697 2.998', key: '151u9p' }],
    ['path', { d: 'M3 5v14a9 3 0 0 0 9.28 2.999', key: 'q2rs2p' }],
    ['circle', { cx: '18', cy: '18', r: '3', key: '1xkwt0' }],
    ['ellipse', { cx: '12', cy: '5', rx: '9', ry: '3', key: 'msslwz' }],
  ],
  'database-x': [
    ['path', { d: 'm17 17 5 5', key: 'p7ous7' }],
    ['path', { d: 'M19.323 13.744A9 3 0 0 0 21 12', key: 'hmry77' }],
    ['path', { d: 'M21 13.127V5', key: '59o5vz' }],
    ['path', { d: 'm22 17-5 5', key: 'gqnmv0' }],
    ['path', { d: 'M3 12a9 3 0 0 0 10.563 2.954', key: '12n094' }],
    ['path', { d: 'M3 5v14a9 3 0 0 0 10 2.981', key: '1sd9ag' }],
    ['ellipse', { cx: '12', cy: '5', rx: '9', ry: '3', key: 'msslwz' }],
  ],
  'database-zap': [
    ['ellipse', { cx: '12', cy: '5', rx: '9', ry: '3', key: 'msslwz' }],
    ['path', { d: 'M3 5v14a9 3 0 0 0 12 2.84', key: '1pfggm' }],
    ['path', { d: 'M21 5v3', key: '17b0gm' }],
    ['path', { d: 'm21 12-3 5h4l-3 5', key: '743b3b' }],
    ['path', { d: 'M3 12a9 3 0 0 0 11.59 2.87', key: 'pho48d' }],
  ],
  database: [
    ['ellipse', { cx: '12', cy: '5', rx: '9', ry: '3', key: 'msslwz' }],
    ['path', { d: 'M3 5v14a9 3 0 0 0 18 0V5', key: 'aqi0yr' }],
    ['path', { d: 'M3 12a9 3 0 0 0 18 0', key: '115u2b' }],
  ],
  'decimals-arrow-left': [
    ['path', { d: 'm13 21-3-3 3-3', key: 's3o1nf' }],
    ['path', { d: 'M20 18H10', key: '14r3mt' }],
    ['path', { d: 'M3 11h.01', key: '1eifu7' }],
    ['rect', { x: '6', y: '3', width: '5', height: '8', rx: '2.5', key: 'v9paqo' }],
  ],
  'decimals-arrow-right': [
    ['path', { d: 'M10 18h10', key: '1y5s8o' }],
    ['path', { d: 'm17 21 3-3-3-3', key: '1ammt0' }],
    ['path', { d: 'M3 11h.01', key: '1eifu7' }],
    ['rect', { x: '15', y: '3', width: '5', height: '8', rx: '2.5', key: '76md6a' }],
    ['rect', { x: '6', y: '3', width: '5', height: '8', rx: '2.5', key: 'v9paqo' }],
  ],
  delete: [
    [
      'path',
      {
        d: 'M10 5a2 2 0 0 0-1.344.519l-6.328 5.74a1 1 0 0 0 0 1.481l6.328 5.741A2 2 0 0 0 10 19h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2z',
        key: '1yo7s0',
      },
    ],
    ['path', { d: 'm12 9 6 6', key: 'anjzzh' }],
    ['path', { d: 'm18 9-6 6', key: '1fp51s' }],
  ],
  dessert: [
    [
      'path',
      {
        d: 'M10.162 3.167A10 10 0 0 0 2 13a2 2 0 0 0 4 0v-1a2 2 0 0 1 4 0v4a2 2 0 0 0 4 0v-4a2 2 0 0 1 4 0v1a2 2 0 0 0 4-.006 10 10 0 0 0-8.161-9.826',
        key: 'xi88qy',
      },
    ],
    ['path', { d: 'M20.804 14.869a9 9 0 0 1-17.608 0', key: '1r28rg' }],
    ['circle', { cx: '12', cy: '4', r: '2', key: 'muu5ef' }],
  ],
  'diagram-flow-horizontal': [
    ['path', { d: 'M8 12h.5a3.5 3.5 0 0 1 3.5 3.5 3.5 3.5 0 0 0 3.5 3.5h.5', key: '54v6bw' }],
    ['path', { d: 'M8.5 12A3.5 3.5 0 0 0 12 8.5 3.5 3.5 0 0 1 15.5 5h.5', key: 'vjwmzy' }],
    ['rect', { x: '16', y: '16', width: '6', height: '6', rx: '1', key: '4q2zg0' }],
    ['rect', { x: '16', y: '2', width: '6', height: '6', rx: '1', key: '2gbqrp' }],
    ['rect', { x: '2', y: '9', width: '6', height: '6', rx: '1', key: 'po7qyj' }],
  ],
  'diagram-flow-vertical': [
    ['path', { d: 'M12 8.5a3.5 3.5 0 0 0 3.5 3.5 3.5 3.5 0 0 1 3.5 3.5v.5', key: '1orimm' }],
    ['path', { d: 'M12 8v.5A3.5 3.5 0 0 1 8.5 12 3.5 3.5 0 0 0 5 15.5v.5', key: '1xnmlw' }],
    ['rect', { x: '16', y: '16', width: '6', height: '6', rx: '1', key: '4q2zg0' }],
    ['rect', { x: '2', y: '16', width: '6', height: '6', rx: '1', key: '8cvhb9' }],
    ['rect', { x: '9', y: '2', width: '6', height: '6', rx: '1', key: '1egb70' }],
  ],
  'diagram-sankey': [
    [
      'path',
      {
        d: 'M21 12c-2.534 0-4.058-.492-5.093-1.08-1.065-.606-1.823-1.425-2.736-2.52-.85-1.02-1.97-2.472-3.557-3.557C7.914 3.68 5.814 3 3 3a1 1 0 0 0-1 1v3a1 1 0 0 0 1 1c1.935 0 3.023.444 3.792.97.881.602 1.512 1.4 2.537 2.63.7.84 1.548 1.827 2.691 2.718',
        key: '1ibtde',
      },
    ],
    [
      'path',
      {
        d: 'M3 16a1 1 0 0 0-1 1v3a1 1 0 0 0 1 1c10 0 10-4 18-4a1 1 0 0 0 1-1v-3a1 1 0 0 0-1-1c-8 0-8 4-18 4',
        key: 'im3x2b',
      },
    ],
    ['path', { d: 'M3 3h18a1 1 0 0 1 1 1v3a1 1 0 0 1-1 1h-8.036', key: 'apwyew' }],
  ],
  diameter: [
    ['circle', { cx: '19', cy: '19', r: '2', key: '17f5cg' }],
    ['circle', { cx: '5', cy: '5', r: '2', key: '1gwv83' }],
    ['path', { d: 'M6.48 3.66a10 10 0 0 1 13.86 13.86', key: 'xr8kdq' }],
    ['path', { d: 'm6.41 6.41 11.18 11.18', key: 'uhpjw7' }],
    ['path', { d: 'M3.66 6.48a10 10 0 0 0 13.86 13.86', key: 'cldpwv' }],
  ],
  'diamond-minus': [
    [
      'path',
      {
        d: 'M2.7 10.3a2.41 2.41 0 0 0 0 3.41l7.59 7.59a2.41 2.41 0 0 0 3.41 0l7.59-7.59a2.41 2.41 0 0 0 0-3.41L13.7 2.71a2.41 2.41 0 0 0-3.41 0z',
        key: '1ey20j',
      },
    ],
    ['path', { d: 'M8 12h8', key: '1wcyev' }],
  ],
  'diamond-percent': [
    [
      'path',
      {
        d: 'M2.7 10.3a2.41 2.41 0 0 0 0 3.41l7.59 7.59a2.41 2.41 0 0 0 3.41 0l7.59-7.59a2.41 2.41 0 0 0 0-3.41L13.7 2.71a2.41 2.41 0 0 0-3.41 0Z',
        key: '1tpxz2',
      },
    ],
    ['path', { d: 'M9.2 9.2h.01', key: '1b7bvt' }],
    ['path', { d: 'm14.5 9.5-5 5', key: '17q4r4' }],
    ['path', { d: 'M14.7 14.8h.01', key: '17nsh4' }],
  ],
  'diamond-plus': [
    ['path', { d: 'M12 8v8', key: 'napkw2' }],
    [
      'path',
      {
        d: 'M2.7 10.3a2.41 2.41 0 0 0 0 3.41l7.59 7.59a2.41 2.41 0 0 0 3.41 0l7.59-7.59a2.41 2.41 0 0 0 0-3.41L13.7 2.71a2.41 2.41 0 0 0-3.41 0z',
        key: '1ey20j',
      },
    ],
    ['path', { d: 'M8 12h8', key: '1wcyev' }],
  ],
  diamond: [
    [
      'path',
      {
        d: 'M2.7 10.3a2.41 2.41 0 0 0 0 3.41l7.59 7.59a2.41 2.41 0 0 0 3.41 0l7.59-7.59a2.41 2.41 0 0 0 0-3.41L13.7 2.71a2.41 2.41 0 0 0-3.41 0Z',
        key: '1tpxz2',
      },
    ],
  ],
  'dice-1': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', ry: '2', key: '1m3agn' }],
    ['path', { d: 'M12 12h.01', key: '1mp3jc' }],
  ],
  'dice-2': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', ry: '2', key: '1m3agn' }],
    ['path', { d: 'M15 9h.01', key: 'x1ddxp' }],
    ['path', { d: 'M9 15h.01', key: 'fzyn71' }],
  ],
  'dice-3': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', ry: '2', key: '1m3agn' }],
    ['path', { d: 'M16 8h.01', key: 'cr5u4v' }],
    ['path', { d: 'M12 12h.01', key: '1mp3jc' }],
    ['path', { d: 'M8 16h.01', key: '18s6g9' }],
  ],
  'dice-4': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', ry: '2', key: '1m3agn' }],
    ['path', { d: 'M16 8h.01', key: 'cr5u4v' }],
    ['path', { d: 'M8 8h.01', key: '1e4136' }],
    ['path', { d: 'M8 16h.01', key: '18s6g9' }],
    ['path', { d: 'M16 16h.01', key: '1f9h7w' }],
  ],
  'dice-5': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', ry: '2', key: '1m3agn' }],
    ['path', { d: 'M16 8h.01', key: 'cr5u4v' }],
    ['path', { d: 'M8 8h.01', key: '1e4136' }],
    ['path', { d: 'M8 16h.01', key: '18s6g9' }],
    ['path', { d: 'M16 16h.01', key: '1f9h7w' }],
    ['path', { d: 'M12 12h.01', key: '1mp3jc' }],
  ],
  'dice-6': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', ry: '2', key: '1m3agn' }],
    ['path', { d: 'M16 8h.01', key: 'cr5u4v' }],
    ['path', { d: 'M16 12h.01', key: '1l6xoz' }],
    ['path', { d: 'M16 16h.01', key: '1f9h7w' }],
    ['path', { d: 'M8 8h.01', key: '1e4136' }],
    ['path', { d: 'M8 12h.01', key: 'czm47f' }],
    ['path', { d: 'M8 16h.01', key: '18s6g9' }],
  ],
  dices: [
    ['rect', { width: '12', height: '12', x: '2', y: '10', rx: '2', ry: '2', key: '6agr2n' }],
    ['path', { d: 'm17.92 14 3.5-3.5a2.24 2.24 0 0 0 0-3l-5-4.92a2.24 2.24 0 0 0-3 0L10 6', key: '1o487t' }],
    ['path', { d: 'M6 18h.01', key: 'uhywen' }],
    ['path', { d: 'M10 14h.01', key: 'ssrbsk' }],
    ['path', { d: 'M15 6h.01', key: 'cblpky' }],
    ['path', { d: 'M18 9h.01', key: '2061c0' }],
  ],
  diff: [
    ['path', { d: 'M12 3v14', key: '7cf3v8' }],
    ['path', { d: 'M5 10h14', key: 'elsbfy' }],
    ['path', { d: 'M5 21h14', key: '11awu3' }],
  ],
  'disc-2': [
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
    ['circle', { cx: '12', cy: '12', r: '4', key: '4exip2' }],
    ['path', { d: 'M12 12h.01', key: '1mp3jc' }],
  ],
  'disc-3': [
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
    ['path', { d: 'M6 12c0-1.7.7-3.2 1.8-4.2', key: 'oqkarx' }],
    ['circle', { cx: '12', cy: '12', r: '2', key: '1c9p78' }],
    ['path', { d: 'M18 12c0 1.7-.7 3.2-1.8 4.2', key: '1eah9h' }],
  ],
  'disc-album': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['circle', { cx: '12', cy: '12', r: '5', key: 'nd82uf' }],
    ['path', { d: 'M12 12h.01', key: '1mp3jc' }],
  ],
  disc: [
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
    ['circle', { cx: '12', cy: '12', r: '2', key: '1c9p78' }],
  ],
  'display-port': [
    ['path', { d: 'M2 12.167a2 2 0 0 0 .59 1.421', key: '1nkcyk' }],
    ['path', { d: 'm2.708 13.706 1.588 1.588', key: 'fi1itl' }],
    ['path', { d: 'M4.414 15.412a2 2 0 0 0 1.42.588', key: '1i6pov' }],
    ['path', { d: 'M6 16h15a1 1 0 0 0 1-1V9a1 1 0 0 0-1-1H3a1 1 0 0 0-1 1v3', key: 'rj9cay' }],
    ['path', { d: 'M7 12h10', key: 'b7w52i' }],
  ],
  divide: [
    ['circle', { cx: '12', cy: '6', r: '1', key: '1bh7o1' }],
    ['line', { x1: '5', x2: '19', y1: '12', y2: '12', key: '13b5wn' }],
    ['circle', { cx: '12', cy: '18', r: '1', key: 'lqb9t5' }],
  ],
  'dna-off': [
    ['path', { d: 'M15 2c-1.35 1.5-2.092 3-2.5 4.5L14 8', key: '1bivrr' }],
    ['path', { d: 'm17 6-2.891-2.891', key: 'xu6p2f' }],
    ['path', { d: 'M2 15c3.333-3 6.667-3 10-3', key: 'nxix30' }],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
    ['path', { d: 'm20 9 .891.891', key: '3xwk7g' }],
    ['path', { d: 'M22 9c-1.5 1.35-3 2.092-4.5 2.5l-1-1', key: '18cutr' }],
    ['path', { d: 'M3.109 14.109 4 15', key: 'q76aoh' }],
    ['path', { d: 'm6.5 12.5 1 1', key: 'cs35ky' }],
    ['path', { d: 'm7 18 2.891 2.891', key: '1sisit' }],
    ['path', { d: 'M9 22c1.35-1.5 2.092-3 2.5-4.5L10 16', key: 'rlvei3' }],
  ],
  dna: [
    ['path', { d: 'm10 16 1.5 1.5', key: '11lckj' }],
    ['path', { d: 'm14 8-1.5-1.5', key: '1ohn8i' }],
    ['path', { d: 'M15 2c-1.798 1.998-2.518 3.995-2.807 5.993', key: '80uv8i' }],
    ['path', { d: 'm16.5 10.5 1 1', key: '696xn5' }],
    ['path', { d: 'm17 6-2.891-2.891', key: 'xu6p2f' }],
    ['path', { d: 'M2 15c6.667-6 13.333 0 20-6', key: '1pyr53' }],
    ['path', { d: 'm20 9 .891.891', key: '3xwk7g' }],
    ['path', { d: 'M3.109 14.109 4 15', key: 'q76aoh' }],
    ['path', { d: 'm6.5 12.5 1 1', key: 'cs35ky' }],
    ['path', { d: 'm7 18 2.891 2.891', key: '1sisit' }],
    ['path', { d: 'M9 22c1.798-1.998 2.518-3.995 2.807-5.993', key: 'q3hbxp' }],
  ],
  dock: [
    ['path', { d: 'M2 8h20', key: 'd11cs7' }],
    ['rect', { width: '20', height: '16', x: '2', y: '4', rx: '2', key: '18n3k1' }],
    ['path', { d: 'M6 16h12', key: 'u522kt' }],
  ],
  dog: [
    ['path', { d: 'M11.25 16.25h1.5L12 17z', key: 'w7jh35' }],
    ['path', { d: 'M16 14v.5', key: '1lajdz' }],
    [
      'path',
      {
        d: 'M4.42 11.247A13.2 13.2 0 0 0 4 14.556C4 18.728 7.582 21 12 21s8-2.272 8-6.444a11.7 11.7 0 0 0-.493-3.309',
        key: '1yfy7i',
      },
    ],
    ['path', { d: 'M8 14v.5', key: '1nzgdb' }],
    [
      'path',
      {
        d: 'M8.5 8.5c-.384 1.05-1.083 2.028-2.344 2.5-1.931.722-3.576-.297-3.656-1-.113-.994 1.177-6.53 4-7 1.923-.321 3.651.845 3.651 2.235A7.5 7.5 0 0 1 14 5.277c0-1.39 1.844-2.598 3.767-2.277 2.823.47 4.113 6.006 4 7-.08.703-1.725 1.722-3.656 1-1.261-.472-1.855-1.45-2.239-2.5',
        key: 'mh9mdg',
      },
    ],
  ],
  doghouse: [
    ['path', { d: 'm2 9.718 8.82-6.333a2 2 0 0 1 2.36 0L22 9.718', key: '1fsnap' }],
    ['path', { d: 'm20 8.282-1.007 10.902A2 2 0 0 1 17 21H7a2 2 0 0 1-1.992-1.816L4 8.282', key: 'bb317v' }],
    ['path', { d: 'M8.5 9.938a7 7 0 0 1 7 0', key: 'xqv16u' }],
    ['path', { d: 'M9 21v-5a3 3 0 0 1 6 0v5', key: '1eplk5' }],
  ],
  'dollar-sign': [
    ['path', { d: 'M12 3v18', key: '108xh3' }],
    ['path', { d: 'M17 5H9.5a1 1 0 0 0 0 7h5a1 1 0 0 1 0 7H6', key: '1q08p3' }],
  ],
  dome: [
    ['path', { d: 'M10 21v-3a2 2 0 0 1 4 0v3', key: 'i5vqng' }],
    ['path', { d: 'M12 2v2', key: 'tus03m' }],
    ['path', { d: 'M18 12v9', key: 'igdtv6' }],
    ['path', { d: 'M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-6a1 1 0 0 1 1-1h18a1 1 0 0 1 1 1z', key: '1nepoz' }],
    ['path', { d: 'M4 12a8 8 0 0 1 16 0', key: '1m6fug' }],
    ['path', { d: 'M6 12v9', key: '9e33v1' }],
  ],
  donut: [
    [
      'path',
      {
        d: 'M20.5 10a2.5 2.5 0 0 1-2.4-3H18a2.95 2.95 0 0 1-2.6-4.4 10 10 0 1 0 6.3 7.1c-.3.2-.8.3-1.2.3',
        key: '19sr3x',
      },
    ],
    ['circle', { cx: '12', cy: '12', r: '3', key: '1v7zrd' }],
  ],
  'door-closed-cog': [
    ['path', { d: 'm14.305 19.53.923-.382', key: '3m78fa' }],
    ['path', { d: 'm15.229 16.852-.924-.383', key: 'qpfz85' }],
    ['path', { d: 'm16.852 15.228-.383-.923', key: '5xggr7' }],
    ['path', { d: 'm16.852 20.773-.383.924', key: '14cn6x' }],
    ['path', { d: 'M19 10.35V5a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2v16', key: '1qihbd' }],
    ['path', { d: 'm19.148 15.228.383-.923', key: '1reyyz' }],
    ['path', { d: 'm19.53 21.697-.382-.924', key: 'x9j19g' }],
    ['path', { d: 'M2 21h8.58', key: '10z3zh' }],
    ['path', { d: 'm20.773 16.852.922-.383', key: '59dfo2' }],
    ['path', { d: 'm20.773 19.148.922.383', key: '1lk755' }],
    ['path', { d: 'M9 12h.01', key: '157uk2' }],
    ['circle', { cx: '18', cy: '18', r: '3', key: '1xkwt0' }],
  ],
  'door-closed-locked': [
    ['path', { d: 'M19 8V5a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2v16', key: '1bwkap' }],
    ['path', { d: 'M2 21h8', key: 'oshpy' }],
    ['path', { d: 'M20 16v-2a2 2 0 0 0-4 0v2', key: '1ubeg1' }],
    ['path', { d: 'M9 12h.01', key: '157uk2' }],
    ['rect', { x: '14', y: '16', width: '8', height: '5', rx: '1', key: '1rp9x2' }],
  ],
  'door-closed-package': [
    ['path', { d: 'M18 13v3', key: '1uyp25' }],
    ['path', { d: 'M19 9V5a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2v16', key: '1poh7q' }],
    ['path', { d: 'M2 21h8', key: 'oshpy' }],
    ['path', { d: 'M9 12h.01', key: '157uk2' }],
    ['rect', { x: '14', y: '13', width: '8', height: '8', rx: '1', key: '1ecvqg' }],
  ],
  'door-closed': [
    ['path', { d: 'M19 21V5a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2v16', key: '13qyi5' }],
    ['path', { d: 'M2 21h20', key: '1nyx9w' }],
    ['path', { d: 'M9 12h.01', key: '157uk2' }],
  ],
  'door-open': [
    ['path', { d: 'M10 21H2', key: '1sthdo' }],
    ['path', { d: 'M10 3H7a2 2 0 0 0-2 2v16', key: '1mrndh' }],
    ['path', { d: 'M14 12h.01', key: '1jfl7z' }],
    [
      'path',
      { d: 'M19 21V5a2 2 0 0 0-1.675-1.974l-6.163-1.013A1 1 0 0 0 10 3v18a1 1 0 0 0 1.124.992z', key: '17movp' },
    ],
    ['path', { d: 'M22 21h-3', key: '1ec3tr' }],
  ],
  'door-stairwell': [
    ['path', { d: 'M12 17v-3a1 1 0 0 1 1-1h6', key: '1qe6tc' }],
    ['path', { d: 'M19 17h-9a1 1 0 0 0-1 1v3', key: '1496l7' }],
    ['path', { d: 'M19 21V5a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2v16', key: '13qyi5' }],
    ['path', { d: 'M19 9h-3a1 1 0 0 0-1 1v3', key: '1pal1c' }],
    ['path', { d: 'M22 21H2', key: '1gy6en' }],
  ],
  dot: [['circle', { cx: '12', cy: '12', r: '1', key: '41hilf' }]],
  download: [
    ['path', { d: 'M12 15V3', key: 'm9g1x1' }],
    ['path', { d: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4', key: 'ih7n3h' }],
    ['path', { d: 'm7 10 5 5 5-5', key: 'brsn70' }],
  ],
  'drafting-compass': [
    ['path', { d: 'm12.99 6.74 1.93 3.44', key: 'iwagvd' }],
    ['path', { d: 'M19.136 12a10 10 0 0 1-14.271 0', key: 'ppmlo4' }],
    ['path', { d: 'm21 21-2.16-3.84', key: 'vylbct' }],
    ['path', { d: 'm3 21 8.02-14.26', key: '1ssaw4' }],
    ['circle', { cx: '12', cy: '5', r: '2', key: 'f1ur92' }],
  ],
  drama: [
    ['path', { d: 'M10 11h.01', key: 'd2at3l' }],
    ['path', { d: 'M14 6h.01', key: 'k028ub' }],
    ['path', { d: 'M18 6h.01', key: '1v4wsw' }],
    ['path', { d: 'M6.5 13.1h.01', key: '1748ia' }],
    ['path', { d: 'M22 5c0 9-4 12-6 12s-6-3-6-12q0-3 6-3c6 0 6 1 6 3', key: '14ml4o' }],
    ['path', { d: 'M17.4 9.9c-.8.8-2 .8-2.8 0', key: '1obv0w' }],
    [
      'path',
      {
        d: 'M10.1 7.1C9 7.2 7.7 7.7 6 8.6c-3.5 2-4.7 3.9-3.7 5.6 4.5 7.8 9.5 8.4 11.2 7.4.9-.5 1.9-2.1 1.9-4.7',
        key: 'rqjl8i',
      },
    ],
    ['path', { d: 'M9.1 16.5c.3-1.1 1.4-1.7 2.4-1.4', key: '1mr6wy' }],
  ],
  drill: [
    ['path', { d: 'M10 18a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1H5a3 3 0 0 1-3-3 1 1 0 0 1 1-1z', key: 'ioqxb1' }],
    [
      'path',
      {
        d: 'M13 10H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1l-.81 3.242a1 1 0 0 1-.97.758H8',
        key: '1rs59n',
      },
    ],
    ['path', { d: 'M14 4h3a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1h-3', key: '105ega' }],
    ['path', { d: 'M18 6h4', key: '66u95g' }],
    ['path', { d: 'm5 10-2 8', key: 'xt2lic' }],
    ['path', { d: 'm7 18 2-8', key: '1bzku2' }],
  ],
  drone: [
    ['path', { d: 'M10 10 7 7', key: 'zp14k7' }],
    ['path', { d: 'm10 14-3 3', key: '1jrpxk' }],
    ['path', { d: 'm14 10 3-3', key: '7tigam' }],
    ['path', { d: 'm14 14 3 3', key: 'vm23p3' }],
    ['path', { d: 'M14.205 4.139a4 4 0 1 1 5.439 5.863', key: '1tm5p2' }],
    ['path', { d: 'M19.637 14a4 4 0 1 1-5.432 5.868', key: '16egi2' }],
    ['path', { d: 'M4.367 10a4 4 0 1 1 5.438-5.862', key: '1wta6a' }],
    ['path', { d: 'M9.795 19.862a4 4 0 1 1-5.429-5.873', key: 'q39hpv' }],
    ['rect', { x: '10', y: '8', width: '4', height: '8', rx: '1', key: 'phrjt1' }],
  ],
  'droplet-off': [
    [
      'path',
      {
        d: 'M18.715 13.186C18.29 11.858 17.384 10.607 16 9.5c-2-1.6-3.5-4-4-6.5a10.7 10.7 0 0 1-.884 2.586',
        key: '8suz2t',
      },
    ],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
    ['path', { d: 'M8.795 8.797A11 11 0 0 1 8 9.5C6 11.1 5 13 5 15a7 7 0 0 0 13.222 3.208', key: '19dw9m' }],
  ],
  droplet: [
    [
      'path',
      {
        d: 'M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5S5 13 5 15a7 7 0 0 0 7 7',
        key: 'jbeoh6',
      },
    ],
  ],
  droplets: [
    [
      'path',
      {
        d: 'M7 16.3c2.2 0 4-1.83 4-4.05 0-1.16-.57-2.26-1.71-3.19S7.29 6.75 7 5.3c-.29 1.45-1.14 2.84-2.29 3.76S3 11.1 3 12.25c0 2.22 1.8 4.05 4 4.05',
        key: '1y4i2v',
      },
    ],
    [
      'path',
      { d: 'M12.56 6.6A11 11 0 0 0 14 3.02c.5 2.5 2 4.9 4 6.5s3 3.5 3 5.5a6.98 6.98 0 0 1-11.91 4.97', key: '6i0rpb' },
    ],
  ],
  drum: [
    ['path', { d: 'm2 2 8 8', key: '1v6059' }],
    ['path', { d: 'm22 2-8 8', key: '173r8a' }],
    ['ellipse', { cx: '12', cy: '9', rx: '10', ry: '5', key: 'liohsx' }],
    ['path', { d: 'M7 13.4v7.9', key: '1yi6u9' }],
    ['path', { d: 'M12 14v8', key: '1tn2tj' }],
    ['path', { d: 'M17 13.4v7.9', key: 'eqz2v3' }],
    ['path', { d: 'M2 9v8a10 5 0 0 0 20 0V9', key: '1750ul' }],
  ],
  drumstick: [
    ['path', { d: 'M15.4 15.63a7.875 6 135 1 1 6.23-6.23 4.5 3.43 135 0 0-6.23 6.23', key: '1dtqwm' }],
    ['path', { d: 'm8.29 12.71-2.6 2.6a2.5 2.5 0 1 0-1.65 4.65A2.5 2.5 0 1 0 8.7 18.3l2.59-2.59', key: '1oq1fw' }],
  ],
  dumbbell: [
    [
      'path',
      {
        d: 'M17.596 12.768a2 2 0 1 0 2.829-2.829l-1.768-1.767a2 2 0 0 0 2.828-2.829l-2.828-2.828a2 2 0 0 0-2.829 2.828l-1.767-1.768a2 2 0 1 0-2.829 2.829z',
        key: '9m4mmf',
      },
    ],
    ['path', { d: 'm2.5 21.5 1.4-1.4', key: '17g3f0' }],
    ['path', { d: 'm20.1 3.9 1.4-1.4', key: '1qn309' }],
    [
      'path',
      {
        d: 'M5.343 21.485a2 2 0 1 0 2.829-2.828l1.767 1.768a2 2 0 1 0 2.829-2.829l-6.364-6.364a2 2 0 1 0-2.829 2.829l1.768 1.767a2 2 0 0 0-2.828 2.829z',
        key: '1t2c92',
      },
    ],
    ['path', { d: 'm9.6 14.4 4.8-4.8', key: '6umqxw' }],
  ],
  'ear-off': [
    ['path', { d: 'M6 18.5a3.5 3.5 0 1 0 7 0c0-1.57.92-2.52 2.04-3.46', key: '1qngmn' }],
    ['path', { d: 'M6 8.5c0-.75.13-1.47.36-2.14', key: 'b06bma' }],
    ['path', { d: 'M8.8 3.15A6.5 6.5 0 0 1 19 8.5c0 1.63-.44 2.81-1.09 3.76', key: 'g10hsz' }],
    ['path', { d: 'M12.5 6A2.5 2.5 0 0 1 15 8.5M10 13a2 2 0 0 0 1.82-1.18', key: 'ygzou7' }],
    ['line', { x1: '2', x2: '22', y1: '2', y2: '22', key: 'a6p6uj' }],
  ],
  ear: [
    ['path', { d: 'M6 8.5a6.5 6.5 0 1 1 13 0c0 6-6 6-6 10a3.5 3.5 0 1 1-7 0', key: '1dfaln' }],
    ['path', { d: 'M15 8.5a2.5 2.5 0 0 0-5 0v1a2 2 0 1 1 0 4', key: '1qnva7' }],
  ],
  'earbuds-off': [
    [
      'path',
      {
        d: 'M10 10v9a2 2 0 0 1-4 0v-8a5 5 0 0 1-3.75-1.693A1 1 0 0 1 2 8.646V5.354a1 1 0 0 1 .25-.661 5 5 0 0 1 1.359-1.084',
        key: '1f5hsb',
      },
    ],
    ['path', { d: 'M14 14v5a2 2 90 0 0 4 0v-1', key: '1kj6i7' }],
    [
      'path',
      {
        d: 'M18 12.343V11a5 5 90 0 0 3.75-1.693 1 1 90 0 0 .25-.661V5.354a1 1 90 0 0-.25-.661A5 5 90 0 0 18 3a4 4 90 0 0-4 4v1.343',
        key: '1mm8w6',
      },
    ],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
  ],
  earbuds: [
    [
      'path',
      {
        d: 'M18 3a4 4 90 0 0-4 4v12a2 2 90 0 0 4 0v-8a5 5 90 0 0 3.75-1.693 1 1 90 0 0 .25-.661V5.354a1 1 90 0 0-.25-.661A5 5 90 0 0 18 3',
        key: '1t981d',
      },
    ],
    [
      'path',
      {
        d: 'M6 3a4 4 0 0 1 4 4v12a2 2 0 0 1-4 0v-8a5 5 0 0 1-3.75-1.693A1 1 0 0 1 2 8.646V5.354a1 1 0 0 1 .25-.661A5 5 0 0 1 6 3',
        key: '179kal',
      },
    ],
  ],
  'earth-lock': [
    ['path', { d: 'M7 3.34V5a3 3 0 0 0 3 3', key: 'w732o8' }],
    ['path', { d: 'M11 21.95V18a2 2 0 0 0-2-2 2 2 0 0 1-2-2v-1a2 2 0 0 0-2-2H2.05', key: 'f02343' }],
    ['path', { d: 'M21.54 15H17a2 2 0 0 0-2 2v4.54', key: '1djwo0' }],
    ['path', { d: 'M12 2a10 10 0 1 0 9.54 13', key: 'zjsr6q' }],
    ['path', { d: 'M20 6V4a2 2 0 1 0-4 0v2', key: '1of5e8' }],
    ['rect', { width: '8', height: '5', x: '14', y: '6', rx: '1', key: '1fmf51' }],
  ],
  earth: [
    ['path', { d: 'M21.54 15H17a2 2 0 0 0-2 2v4.54', key: '1djwo0' }],
    [
      'path',
      { d: 'M7 3.34V5a3 3 0 0 0 3 3 2 2 0 0 1 2 2c0 1.1.9 2 2 2a2 2 0 0 0 2-2c0-1.1.9-2 2-2h3.17', key: '15o9aq' },
    ],
    ['path', { d: 'M11 21.95V18a2 2 0 0 0-2-2 2 2 0 0 1-2-2v-1a2 2 0 0 0-2-2H2.05', key: 'f02343' }],
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
  ],
  eclipse: [
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
    ['path', { d: 'M12 2a7 7 0 1 0 10 10', key: '1yuj32' }],
  ],
  'egg-fried': [
    ['circle', { cx: '11.5', cy: '12.5', r: '3.5', key: '1cl1mi' }],
    [
      'path',
      {
        d: 'M3 8c0-3.5 2.5-6 6.5-6 5 0 4.83 3 7.5 5s5 2 5 6c0 4.5-2.5 6.5-7 6.5-2.5 0-2.5 2.5-6 2.5s-7-2-7-5.5c0-3 1.5-3 1.5-5C3.5 10 3 9 3 8',
        key: '1mbs5d',
      },
    ],
  ],
  'egg-off': [
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
    ['path', { d: 'M20 14.347V14c0-6-4-12-8-12-1.078 0-2.157.436-3.157 1.19', key: '13g2jy' }],
    ['path', { d: 'M6.206 6.21C4.871 8.4 4 11.2 4 14a8 8 0 0 0 14.568 4.568', key: '1581id' }],
  ],
  egg: [['path', { d: 'M12 2C8 2 4 8 4 14a8 8 0 0 0 16 0c0-6-4-12-8-12', key: '1le142' }]],
  'eighth-note': [
    ['path', { d: 'm19 6-5.2-3.9a.5.5 0 0 0-.8.4V18', key: 'nsdg4r' }],
    ['circle', { cx: '9', cy: '18', r: '4', key: '1972g7' }],
  ],
  'eighth-notes': [
    ['path', { d: 'M21 16V3a1 1 0 0 0-1.28-.96l-10 2.917a1 1 0 0 0-.72.96V19', key: 'uy6ho8' }],
    ['circle', { cx: '18', cy: '16', r: '3', key: '1hluhg' }],
    ['circle', { cx: '6', cy: '19', r: '3', key: '1kj8tv' }],
  ],
  eject: [
    [
      'path',
      { d: 'M4 13a1 1 0 0 1-.72-1.695l7.257-7.668a2 2 0 0 1 2.926 0l7.256 7.668A1 1 0 0 1 20 13z', key: 'ua5u6w' },
    ],
    ['rect', { x: '3', y: '17', width: '18', height: '4', rx: '1', key: 'kj6cfs' }],
  ],
  elevator: [
    ['path', { d: 'm18 10 2-2 2 2', key: '1g5tfs' }],
    ['path', { d: 'm18 14 2 2 2-2', key: '63ovq' }],
    ['path', { d: 'M2 19h14', key: '188xsu' }],
    ['path', { d: 'M4 19V7a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v12', key: 'uiogss' }],
    ['path', { d: 'M9 5v14', key: '1sj3rn' }],
  ],
  ellipse: [['ellipse', { cx: '12', cy: '12', rx: '10', ry: '6', key: 'swdkt4' }]],
  'ellipsis-vertical': [
    ['circle', { cx: '12', cy: '12', r: '1', key: '41hilf' }],
    ['circle', { cx: '12', cy: '5', r: '1', key: 'gxeob9' }],
    ['circle', { cx: '12', cy: '19', r: '1', key: 'lyex9k' }],
  ],
  ellipsis: [
    ['circle', { cx: '12', cy: '12', r: '1', key: '41hilf' }],
    ['circle', { cx: '19', cy: '12', r: '1', key: '1wjl8i' }],
    ['circle', { cx: '5', cy: '12', r: '1', key: '1pcz8c' }],
  ],
  'emirati-dirham': [
    ['path', { d: 'M11 4a8 8 0 0 1 0 16H6.406A.4.4 0 0 1 6 19.594V4.406A.4.4 0 0 1 6.406 4z', key: '1vb4d1' }],
    ['path', { d: 'M4 10h17', key: 'pjix64' }],
    ['path', { d: 'M4 14h17', key: '426kq0' }],
  ],
  engine: [
    ['path', { d: 'M10 3h6', key: '1f0zxz' }],
    ['path', { d: 'M13 3v4', key: 'vu7fyc' }],
    ['path', { d: 'M2 10v6', key: 'c2i6v8' }],
    ['path', { d: 'M2 13h4', key: '14htpc' }],
    [
      'path',
      {
        d: 'M6 16a2 2 0 0 0 2 2h1a2 2 0 0 1 1.6.8l.3.4a2 2 0 0 0 1.6.8h2.264a2 2 0 0 0 1.789-1.106l1.67-3.341a1 1 0 0 1 .895-.553H21a1 1 0 0 0 1-1v-4a1 1 0 0 0-1-1h-3.5a1 1 0 0 1-.8-.4l-.9-1.2A1 1 0 0 0 15 7h-4a1 1 0 0 0-.8.4l-.9 1.2a1 1 0 0 1-.8.4H7a1 1 0 0 0-1 1z',
        key: 'izch9p',
      },
    ],
  ],
  'equal-approximately-not': [
    ['path', { d: 'M5 15a6.5 6.5 0 0 1 7 0 6.5 6.5 0 0 0 7 0', key: 'yrdkhy' }],
    ['path', { d: 'M5 9a6.5 6.5 0 0 1 7 0 6.5 6.5 0 0 0 7 0', key: 'gzkvyz' }],
    ['line', { x1: '19', x2: '5', y1: '5', y2: '19', key: '1x9vlm' }],
  ],
  'equal-approximately': [
    ['path', { d: 'M5 15a6.5 6.5 0 0 1 7 0 6.5 6.5 0 0 0 7 0', key: 'yrdkhy' }],
    ['path', { d: 'M5 9a6.5 6.5 0 0 1 7 0 6.5 6.5 0 0 0 7 0', key: 'gzkvyz' }],
  ],
  'equal-not': [
    ['line', { x1: '5', x2: '19', y1: '9', y2: '9', key: '1nwqeh' }],
    ['line', { x1: '5', x2: '19', y1: '15', y2: '15', key: 'g8yjpy' }],
    ['line', { x1: '19', x2: '5', y1: '5', y2: '19', key: '1x9vlm' }],
  ],
  equal: [
    ['line', { x1: '5', x2: '19', y1: '9', y2: '9', key: '1nwqeh' }],
    ['line', { x1: '5', x2: '19', y1: '15', y2: '15', key: 'g8yjpy' }],
  ],
  eraser: [
    [
      'path',
      {
        d: 'M21 21H8a2 2 0 0 1-1.42-.587l-3.994-3.999a2 2 0 0 1 0-2.828l10-10a2 2 0 0 1 2.829 0l5.999 6a2 2 0 0 1 0 2.828L12.834 21',
        key: 'g5wo59',
      },
    ],
    ['path', { d: 'm5.082 11.09 8.828 8.828', key: '1wx5vj' }],
  ],
  'ethernet-port': [
    ['path', { d: 'M10 8v1', key: '1talb4' }],
    ['path', { d: 'M14 8v1', key: '1rsfgr' }],
    ['path', { d: 'M18 8v1', key: 'gnkwox' }],
    [
      'path',
      {
        d: 'M19 17a2 2 0 0 0-1.765 1.059l-.47.882A2 2 0 0 1 15 20H9a2 2 0 0 1-1.765-1.059l-.47-.882A2 2 0 0 0 5 17H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2z',
        key: '192n2p',
      },
    ],
    ['path', { d: 'M6 8v1', key: '1636ez' }],
  ],
  euro: [
    ['path', { d: 'M4 10h12', key: '1y6xl8' }],
    ['path', { d: 'M4 14h9', key: '1loblj' }],
    ['path', { d: 'M19 6a7.7 7.7 0 0 0-5.2-2A7.9 7.9 0 0 0 6 12c0 4.4 3.5 8 7.8 8 2 0 3.8-.8 5.2-2', key: '1j6lzo' }],
  ],
  'ev-charger': [
    ['path', { d: 'M14 13h2a2 2 0 0 1 2 2v2a2 2 0 0 0 4 0v-6.998a2 2 0 0 0-.59-1.42L18 5', key: '1wtuz0' }],
    ['path', { d: 'M14 21V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v16', key: 'e09ifn' }],
    ['path', { d: 'M2 21h13', key: '1x0fut' }],
    ['path', { d: 'M3 7h11', key: '19efrr' }],
    ['path', { d: 'm9 11-2 3h3l-2 3', key: 'lmzxi1' }],
  ],
  'exclamation-mark': [
    ['path', { d: 'M12 15V4', key: '1w66p8' }],
    ['path', { d: 'M12 20h.01', key: 'zekei9' }],
  ],
  expand: [
    ['path', { d: 'm15 15 6 6', key: '1s409w' }],
    ['path', { d: 'm15 9 6-6', key: 'ko1vev' }],
    ['path', { d: 'M21 16v5h-5', key: '1ck2sf' }],
    ['path', { d: 'M21 8V3h-5', key: '1qoq8a' }],
    ['path', { d: 'M3 16v5h5', key: '1t08am' }],
    ['path', { d: 'm3 21 6-6', key: 'wwnumi' }],
    ['path', { d: 'M3 8V3h5', key: '1ln10m' }],
    ['path', { d: 'M9 9 3 3', key: 'v551iv' }],
  ],
  'external-link': [
    ['path', { d: 'M15 3h6v6', key: '1q9fwt' }],
    ['path', { d: 'M10 14 21 3', key: 'gplh6r' }],
    ['path', { d: 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6', key: 'a6xqqp' }],
  ],
  'eye-closed': [
    ['path', { d: 'm15 18-.722-3.25', key: '1j64jw' }],
    ['path', { d: 'M2 8a10.645 10.645 0 0 0 20 0', key: '1e7gxb' }],
    ['path', { d: 'm20 15-1.726-2.05', key: '1cnuld' }],
    ['path', { d: 'm4 15 1.726-2.05', key: '1dsqqd' }],
    ['path', { d: 'm9 18 .722-3.25', key: 'ypw2yx' }],
  ],
  'eye-dashed': [
    ['path', { d: 'M13.054 18.946a11 11 0 0 1-2.11 0', key: '1lgjj0' }],
    ['path', { d: 'M13.054 5.054a11 11 0 0 0-2.11-.001', key: 'f7voaa' }],
    ['path', { d: 'M17.072 6.274a11 11 0 0 1 1.753 1.173', key: '1rga24' }],
    ['path', { d: 'M18.825 16.552a11 11 0 0 1-1.753 1.174', key: 'jfvai2' }],
    ['path', { d: 'M2.514 13.303a11 11 0 0 1-.452-.954 1 1 0 0 1 0-.697 11 11 0 0 1 .45-.955', key: '1deed4' }],
    ['path', { d: 'M21.485 10.697a11 11 0 0 1 .453.955 1 1 0 0 1 0 .697 11 11 0 0 1-.453.954', key: '1k4xil' }],
    ['path', { d: 'M5.173 7.448a11 11 0 0 1 1.753-1.174', key: 'mwd8rq' }],
    ['path', { d: 'M6.926 17.726a11 11 0 0 1-1.753-1.174', key: '15rpim' }],
    ['circle', { cx: '12', cy: '12', r: '3', key: '1v7zrd' }],
  ],
  'eye-off': [
    [
      'path',
      {
        d: 'M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.8 10.8 0 0 1-1.444 2.49',
        key: 'sschsj',
      },
    ],
    ['path', { d: 'M14.084 14.158a3 3 0 0 1-4.242-4.242', key: '151rxh' }],
    [
      'path',
      {
        d: 'M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143',
        key: '13bj9a',
      },
    ],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
  ],
  eye: [
    [
      'path',
      {
        d: 'M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0',
        key: '1nclc0',
      },
    ],
    ['circle', { cx: '12', cy: '12', r: '3', key: '1v7zrd' }],
  ],
  'face-angry': [
    ['path', { d: 'M15 12v-1.584', key: '1md67h' }],
    ['path', { d: 'M17 10a5 5 0 0 0-3 1', key: 'aaohfy' }],
    ['path', { d: 'M7 10a5 5 0 0 1 3 1', key: '2lcw43' }],
    ['path', { d: 'M9 12v-1.584', key: 'cfo04w' }],
    ['path', { d: 'M9 17a5 5 0 0 1 6.001 0', key: 'bq0t35' }],
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
  ],
  'face-expressionless': [
    ['path', { d: 'M14 10h2', key: '1lstlu' }],
    ['path', { d: 'M8 10h2', key: '66od0' }],
    ['path', { d: 'M8 16h8', key: '10ke2u' }],
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
  ],
  'face-grinning': [
    ['path', { d: 'M15 10V9', key: '4dkmfx' }],
    [
      'path',
      { d: 'M7.084 14.302a5.12 5.12 0 0 0 9.833 0 .24.24 0 0 0-.235-.302H7.32a.24.24 0 0 0-.235.302', key: '1iakg5' },
    ],
    ['path', { d: 'M9 10V9', key: '1lazqi' }],
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
  ],
  'face-neutral': [
    ['path', { d: 'M15 10V9', key: '4dkmfx' }],
    ['path', { d: 'M8 16h8', key: '10ke2u' }],
    ['path', { d: 'M9 10V9', key: '1lazqi' }],
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
  ],
  'face-slightly-frowning': [
    ['path', { d: 'M15 10V9', key: '4dkmfx' }],
    ['path', { d: 'M9 10V9', key: '1lazqi' }],
    ['path', { d: 'M9 16a5 5 0 0 1 6 0', key: 'qm5ecf' }],
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
  ],
  'face-slightly-smiling-plus': [
    ['path', { d: 'M13.267 2.08a10 10 0 1 0 8.653 8.653', key: '1r0c57' }],
    ['path', { d: 'M15 10V9', key: '4dkmfx' }],
    ['path', { d: 'M16 5h6', key: '1vod17' }],
    ['path', { d: 'M16.472 15a6 6 0 0 1-8.943 0', key: 'rfp2pa' }],
    ['path', { d: 'M19 2v6', key: '4bpg5p' }],
    ['path', { d: 'M9 10V9', key: '1lazqi' }],
  ],
  'face-slightly-smiling': [
    ['path', { d: 'M15 10V9', key: '4dkmfx' }],
    ['path', { d: 'M16.472 15a6 6 0 0 1-8.943 0', key: 'rfp2pa' }],
    ['path', { d: 'M9 10V9', key: '1lazqi' }],
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
  ],
  factory: [
    ['path', { d: 'M12 16h.01', key: '1drbdi' }],
    ['path', { d: 'M16 16h.01', key: '1f9h7w' }],
    [
      'path',
      {
        d: 'M3 19a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8.5a.5.5 0 0 0-.769-.422l-4.462 2.844A.5.5 0 0 1 15 10.5v-2a.5.5 0 0 0-.769-.422L9.77 10.922A.5.5 0 0 1 9 10.5V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2z',
        key: '1iv0i2',
      },
    ],
    ['path', { d: 'M8 16h.01', key: '18s6g9' }],
  ],
  fan: [
    [
      'path',
      {
        d: 'M10.827 16.379a6.082 6.082 0 0 1-8.618-7.002l5.412 1.45a6.082 6.082 0 0 1 7.002-8.618l-1.45 5.412a6.082 6.082 0 0 1 8.618 7.002l-5.412-1.45a6.082 6.082 0 0 1-7.002 8.618z',
        key: '17audj',
      },
    ],
    ['path', { d: 'M12 12v.01', key: 'u5ubse' }],
  ],
  'fast-forward': [
    ['path', { d: 'M12 6a2 2 0 0 1 3.414-1.414l6 6a2 2 0 0 1 0 2.828l-6 6A2 2 0 0 1 12 18z', key: 'b19h5q' }],
    ['path', { d: 'M2 6a2 2 0 0 1 3.414-1.414l6 6a2 2 0 0 1 0 2.828l-6 6A2 2 0 0 1 2 18z', key: 'h7h5ge' }],
  ],
  faucet: [
    ['path', { d: 'M10.083 5.428 5.57 4.083a2 2 0 1 0 .001 3.834l4.512-1.345', key: '1h56le' }],
    ['path', { d: 'M12 8v3', key: 'hwp4zt' }],
    ['path', { d: 'm13.917 5.428 4.511-1.345a2 2 0 1 1 0 3.834l-4.51-1.345', key: '1lmiqf' }],
    ['path', { d: 'M18 17v-4.006', key: '1ovurp' }],
    ['path', { d: 'M22 11v8', key: '15un1y' }],
    [
      'path',
      {
        d: 'M22 12h-3a1 1 0 0 0-1 .994h-2.539a4 4 0 0 0-6.915-.012L7 13a5 5 0 0 0-5 5v1a1 1 0 0 0 1 1h2a1 1 0 0 0 1-1v-1a1 1 0 0 1 .995-1l1.552.018a4 4 0 0 0 6.907 0L18 17a1 1 0 0 0 1 1h3',
        key: '1ufrig',
      },
    ],
    ['circle', { cx: '12', cy: '6', r: '2', key: '1jj5th' }],
  ],
  feather: [
    [
      'path',
      {
        d: 'M14.086 18.412A2 2 0 0 1 12.67 19H5v-7.672a2 2 0 0 1 .586-1.414L11.75 3.75a6 6 0 1 1 8.49 8.49z',
        key: '15s9da',
      },
    ],
    ['path', { d: 'M16 8 2 22', key: 'vp34q' }],
    ['path', { d: 'M17.488 15H9', key: '16yirz' }],
  ],
  fence: [
    ['path', { d: 'M4 3 2 5v15c0 .6.4 1 1 1h2c.6 0 1-.4 1-1V5Z', key: '1n2rgs' }],
    ['path', { d: 'M6 8h4', key: 'utf9t1' }],
    ['path', { d: 'M6 18h4', key: '12yh4b' }],
    ['path', { d: 'm12 3-2 2v15c0 .6.4 1 1 1h2c.6 0 1-.4 1-1V5Z', key: '3ha7mj' }],
    ['path', { d: 'M14 8h4', key: '1r8wg2' }],
    ['path', { d: 'M14 18h4', key: '1t3kbu' }],
    ['path', { d: 'm20 3-2 2v15c0 .6.4 1 1 1h2c.6 0 1-.4 1-1V5Z', key: 'dfd4e2' }],
  ],
  'ferris-wheel': [
    ['circle', { cx: '12', cy: '12', r: '2', key: '1c9p78' }],
    ['path', { d: 'M12 2v4', key: '3427ic' }],
    ['path', { d: 'm6.8 15-3.5 2', key: 'hjy98k' }],
    ['path', { d: 'm20.7 7-3.5 2', key: 'f08gto' }],
    ['path', { d: 'M6.8 9 3.3 7', key: '1aevh4' }],
    ['path', { d: 'm20.7 17-3.5-2', key: '1liqo3' }],
    ['path', { d: 'm9 22 3-8 3 8', key: 'wees03' }],
    ['path', { d: 'M8 22h8', key: 'rmew8v' }],
    ['path', { d: 'M18 18.7a9 9 0 1 0-12 0', key: 'dhzg4g' }],
  ],
  'file-archive': [
    [
      'path',
      {
        d: 'M13.659 22H18a2 2 0 0 0 2-2V8a2.4 2.4 0 0 0-.706-1.706l-3.588-3.588A2.4 2.4 0 0 0 14 2H6a2 2 0 0 0-2 2v11.5',
        key: '4pqfef',
      },
    ],
    ['path', { d: 'M14 2v5a1 1 0 0 0 1 1h5', key: 'wfsgrz' }],
    ['path', { d: 'M8 12v-1', key: '1ej8lb' }],
    ['path', { d: 'M8 18v-2', key: 'qcmpov' }],
    ['path', { d: 'M8 7V6', key: '1nbb54' }],
    ['circle', { cx: '8', cy: '20', r: '2', key: 'ckkr5m' }],
  ],
  'file-axis-3d': [
    [
      'path',
      {
        d: 'M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z',
        key: '1oefj6',
      },
    ],
    ['path', { d: 'M14 2v5a1 1 0 0 0 1 1h5', key: 'wfsgrz' }],
    ['path', { d: 'm8 18 4-4', key: '12zab0' }],
    ['path', { d: 'M8 10v8h8', key: 'tlaukw' }],
  ],
  'file-badge': [
    [
      'path',
      {
        d: 'M13 22h5a2 2 0 0 0 2-2V8a2.4 2.4 0 0 0-.706-1.706l-3.588-3.588A2.4 2.4 0 0 0 14 2H6a2 2 0 0 0-2 2v3.3',
        key: 'cvl1xm',
      },
    ],
    ['path', { d: 'M14 2v5a1 1 0 0 0 1 1h5', key: 'wfsgrz' }],
    [
      'path',
      {
        d: 'm7.69 16.479 1.29 4.88a.5.5 0 0 1-.698.591l-1.843-.849a1 1 0 0 0-.879.001l-1.846.85a.5.5 0 0 1-.692-.593l1.29-4.88',
        key: '1ff7gj',
      },
    ],
    ['circle', { cx: '6', cy: '14', r: '3', key: 'a1xfv6' }],
  ],
  'file-box': [
    ['path', { d: 'M14 2v5a1 1 0 0 0 1 1h5', key: 'wfsgrz' }],
    [
      'path',
      {
        d: 'M14.692 22H18a2 2 0 0 0 2-2V8a2.4 2.4 0 0 0-.706-1.706l-3.588-3.588A2.4 2.4 0 0 0 14 2H6a2 2 0 0 0-2 2v3.804',
        key: '2jnu99',
      },
    ],
    ['path', { d: 'M2.264 13.752 7 16.5l4.737-2.748', key: 't73mg3' }],
    [
      'path',
      {
        d: 'M2.995 13.014A2 2 0 0 0 2 14.744v3.516a2 2 0 0 0 .996 1.73l3 1.74a2 2 0 0 0 2.008 0l3-1.74A2 2 0 0 0 12 18.26v-3.517a2 2 0 0 0-.995-1.73l-3-1.742a2 2 0 0 0-1.892-.064z',
        key: '16ed4v',
      },
    ],
    ['path', { d: 'M7 16.5V22', key: '1i1gou' }],
  ],
  'file-braces-corner': [
    [
      'path',
      {
        d: 'M14 22h4a2 2 0 0 0 2-2V8a2.4 2.4 0 0 0-.706-1.706l-3.588-3.588A2.4 2.4 0 0 0 14 2H6a2 2 0 0 0-2 2v6',
        key: '14cnrg',
      },
    ],
    ['path', { d: 'M14 2v5a1 1 0 0 0 1 1h5', key: 'wfsgrz' }],
    ['path', { d: 'M5 14a1 1 0 0 0-1 1v2a1 1 0 0 1-1 1 1 1 0 0 1 1 1v2a1 1 0 0 0 1 1', key: 'sr0ebq' }],
    ['path', { d: 'M9 22a1 1 0 0 0 1-1v-2a1 1 0 0 1 1-1 1 1 0 0 1-1-1v-2a1 1 0 0 0-1-1', key: 'w793db' }],
  ],
  'file-braces': [
    [
      'path',
      {
        d: 'M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z',
        key: '1oefj6',
      },
    ],
    ['path', { d: 'M14 2v5a1 1 0 0 0 1 1h5', key: 'wfsgrz' }],
    ['path', { d: 'M10 12a1 1 0 0 0-1 1v1a1 1 0 0 1-1 1 1 1 0 0 1 1 1v1a1 1 0 0 0 1 1', key: '1oajmo' }],
    ['path', { d: 'M14 18a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1 1 1 0 0 1-1-1v-1a1 1 0 0 0-1-1', key: 'mpwhp6' }],
  ],
  'file-chart-column-increasing': [
    [
      'path',
      {
        d: 'M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z',
        key: '1oefj6',
      },
    ],
    ['path', { d: 'M14 2v5a1 1 0 0 0 1 1h5', key: 'wfsgrz' }],
    ['path', { d: 'M8 18v-2', key: 'qcmpov' }],
    ['path', { d: 'M12 18v-4', key: 'q1q25u' }],
    ['path', { d: 'M16 18v-6', key: '15y0np' }],
  ],
  'file-chart-column': [
    [
      'path',
      {
        d: 'M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z',
        key: '1oefj6',
      },
    ],
    ['path', { d: 'M14 2v5a1 1 0 0 0 1 1h5', key: 'wfsgrz' }],
    ['path', { d: 'M8 18v-1', key: 'zg0ygc' }],
    ['path', { d: 'M12 18v-6', key: '17g6i2' }],
    ['path', { d: 'M16 18v-3', key: 'j5jt4h' }],
  ],
  'file-chart-line': [
    [
      'path',
      {
        d: 'M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z',
        key: '1oefj6',
      },
    ],
    ['path', { d: 'M14 2v5a1 1 0 0 0 1 1h5', key: 'wfsgrz' }],
    ['path', { d: 'm16 13-3.5 3.5-2-2L8 17', key: 'zz7yod' }],
  ],
  'file-chart-pie': [
    [
      'path',
      {
        d: 'M15.941 22H18a2 2 0 0 0 2-2V8a2.4 2.4 0 0 0-.706-1.704l-3.588-3.588A2.4 2.4 0 0 0 14 2H6a2 2 0 0 0-2 2v3.512',
        key: '13hoie',
      },
    ],
    ['path', { d: 'M14 2v5a1 1 0 0 0 1 1h5', key: 'wfsgrz' }],
    ['path', { d: 'M4.017 11.512a6 6 0 1 0 8.466 8.475', key: 's6vs5t' }],
    [
      'path',
      {
        d: 'M9 16a1 1 0 0 1-1-1v-4c0-.552.45-1.008.995-.917a6 6 0 0 1 4.922 4.922c.091.544-.365.995-.917.995z',
        key: '1dl6s6',
      },
    ],
  ],
  'file-check-corner': [
    [
      'path',
      {
        d: 'M10.5 22H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.706.706l3.588 3.588A2.4 2.4 0 0 1 20 8v6',
        key: 'g5mvt7',
      },
    ],
    ['path', { d: 'M14 2v5a1 1 0 0 0 1 1h5', key: 'wfsgrz' }],
    ['path', { d: 'm14 20 2 2 4-4', key: '15kota' }],
  ],
  'file-check': [
    [
      'path',
      {
        d: 'M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z',
        key: '1oefj6',
      },
    ],
    ['path', { d: 'M14 2v5a1 1 0 0 0 1 1h5', key: 'wfsgrz' }],
    ['path', { d: 'm9 15 2 2 4-4', key: '1grp1n' }],
  ],
  'file-clock': [
    ['path', { d: 'M14 2v5a1 1 0 0 0 1 1h5', key: 'wfsgrz' }],
    [
      'path',
      {
        d: 'M14.5 22H18a2 2 0 0 0 2-2V8a2.4 2.4 0 0 0-.706-1.706l-3.588-3.588A2.4 2.4 0 0 0 14 2H6a2 2 0 0 0-2 2v4.512',
        key: '10j71e',
      },
    ],
    ['path', { d: 'M7 15.5v1.7l1 .625', key: 'cwgthf' }],
    ['circle', { cx: '7', cy: '17', r: '5', key: '1gmidx' }],
  ],
  'file-code-corner': [
    [
      'path',
      {
        d: 'M4 12.15V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.706.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2h-3.35',
        key: '1wthlu',
      },
    ],
    ['path', { d: 'M14 2v5a1 1 0 0 0 1 1h5', key: 'wfsgrz' }],
    ['path', { d: 'm5 16-3 3 3 3', key: '331omg' }],
    ['path', { d: 'm9 22 3-3-3-3', key: 'lsp7cz' }],
  ],
  'file-code': [
    [
      'path',
      {
        d: 'M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z',
        key: '1oefj6',
      },
    ],
    ['path', { d: 'M14 2v5a1 1 0 0 0 1 1h5', key: 'wfsgrz' }],
    ['path', { d: 'M10 12.5 8 15l2 2.5', key: '1tg20x' }],
    ['path', { d: 'm14 12.5 2 2.5-2 2.5', key: 'yinavb' }],
  ],
  'file-cog': [
    ['path', { d: 'M15 8a1 1 0 0 1-1-1V2a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8z', key: '1ckgky' }],
    ['path', { d: 'M20 8v12a2 2 0 0 1-2 2h-4.182', key: '1726p0' }],
    ['path', { d: 'm3.305 19.53.923-.382', key: 'ao1pio' }],
    ['path', { d: 'M4 10.592V4a2 2 0 0 1 2-2h8', key: '1foop0' }],
    ['path', { d: 'm4.228 16.852-.924-.383', key: '1fv9zy' }],
    ['path', { d: 'm5.852 15.228-.383-.923', key: '1a9hc2' }],
    ['path', { d: 'm5.852 20.772-.383.924', key: '1sh9ke' }],
    ['path', { d: 'm8.148 15.228.383-.923', key: '4yu6lf' }],
    ['path', { d: 'm8.53 21.696-.382-.924', key: '18b0s9' }],
    ['path', { d: 'm9.773 16.852.922-.383', key: 'ti6xop' }],
    ['path', { d: 'm9.773 19.148.922.383', key: 'rws47d' }],
    ['circle', { cx: '7', cy: '18', r: '3', key: 'lvkj7j' }],
  ],
  'file-database': [
    ['path', { d: 'M12 12v8a5 2 0 0 1-10 0v-8', key: 'dxyrw1' }],
    ['path', { d: 'M12 16a5 2 0 0 1-10 0', key: '165kkq' }],
    ['path', { d: 'M14 2v5a1 1 0 0 0 1 1h5', key: 'wfsgrz' }],
    [
      'path',
      {
        d: 'M4 6.3V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.706.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2h-2.43',
        key: '1xnmth',
      },
    ],
    ['ellipse', { cx: '7', cy: '12', rx: '5', ry: '2', key: 'i6ea8s' }],
  ],
  'file-diff': [
    [
      'path',
      {
        d: 'M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z',
        key: '1oefj6',
      },
    ],
    ['path', { d: 'M9 10h6', key: '9gxzsh' }],
    ['path', { d: 'M12 13V7', key: 'h0r20n' }],
    ['path', { d: 'M9 17h6', key: 'r8uit2' }],
  ],
  'file-digit': [
    [
      'path',
      {
        d: 'M4 12V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.706.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2',
        key: 'jrl274',
      },
    ],
    ['path', { d: 'M14 2v5a1 1 0 0 0 1 1h5', key: 'wfsgrz' }],
    ['path', { d: 'M10 16h2v6', key: '1bxocy' }],
    ['path', { d: 'M10 22h4', key: 'ceow96' }],
    ['rect', { x: '2', y: '16', width: '4', height: '6', rx: '2', key: 'r45zd0' }],
  ],
  'file-down': [
    [
      'path',
      {
        d: 'M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z',
        key: '1oefj6',
      },
    ],
    ['path', { d: 'M14 2v5a1 1 0 0 0 1 1h5', key: 'wfsgrz' }],
    ['path', { d: 'M12 18v-6', key: '17g6i2' }],
    ['path', { d: 'm9 15 3 3 3-3', key: '1npd3o' }],
  ],
  'file-exclamation-point': [
    [
      'path',
      {
        d: 'M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z',
        key: '1oefj6',
      },
    ],
    ['path', { d: 'M12 9v4', key: 'juzpu7' }],
    ['path', { d: 'M12 17h.01', key: 'p32p05' }],
  ],
  'file-headphone': [
    [
      'path',
      {
        d: 'M4 6.835V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.706.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2h-.343',
        key: '1vfytu',
      },
    ],
    ['path', { d: 'M14 2v5a1 1 0 0 0 1 1h5', key: 'wfsgrz' }],
    [
      'path',
      { d: 'M2 19a2 2 0 0 1 4 0v1a2 2 0 0 1-4 0v-4a6 6 0 0 1 12 0v4a2 2 0 0 1-4 0v-1a2 2 0 0 1 4 0', key: '1etmh7' },
    ],
  ],
  'file-heart': [
    [
      'path',
      {
        d: 'M13 22h5a2 2 0 0 0 2-2V8a2.4 2.4 0 0 0-.706-1.706l-3.588-3.588A2.4 2.4 0 0 0 14 2H6a2 2 0 0 0-2 2v7',
        key: 'oagw2b',
      },
    ],
    ['path', { d: 'M14 2v5a1 1 0 0 0 1 1h5', key: 'wfsgrz' }],
    [
      'path',
      {
        d: 'M3.62 18.8A2.25 2.25 0 1 1 7 15.836a2.25 2.25 0 1 1 3.38 2.966l-2.626 2.856a1 1 0 0 1-1.507 0z',
        key: 'rg3psg',
      },
    ],
  ],
  'file-image': [
    [
      'path',
      {
        d: 'M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z',
        key: '1oefj6',
      },
    ],
    ['path', { d: 'M14 2v5a1 1 0 0 0 1 1h5', key: 'wfsgrz' }],
    ['circle', { cx: '10', cy: '12', r: '2', key: '737tya' }],
    ['path', { d: 'm20 17-1.296-1.296a2.41 2.41 0 0 0-3.408 0L9 22', key: 'wt3hpn' }],
  ],
  'file-input': [
    ['path', { d: 'M14 2v5a1 1 0 0 0 1 1h5', key: 'wfsgrz' }],
    [
      'path',
      {
        d: 'M4 11V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.706.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-1',
        key: '1q9hii',
      },
    ],
    ['path', { d: 'M4 15h8', key: 'sdjaon' }],
    ['path', { d: 'm9 18 3-3-3-3', key: '112psh' }],
  ],
  'file-key': [
    ['path', { d: 'M14 2v5a1 1 0 0 0 1 1h5', key: 'wfsgrz' }],
    ['path', { d: 'M4 12v6', key: 'bg1pfk' }],
    ['path', { d: 'M4 14h2', key: '1sf9f8' }],
    [
      'path',
      {
        d: 'M9.65 22H18a2 2 0 0 0 2-2V8a2.4 2.4 0 0 0-.706-1.706l-3.588-3.588A2.4 2.4 0 0 0 14 2H6a2 2 0 0 0-2 2v4',
        key: 'd56i0q',
      },
    ],
    ['circle', { cx: '4', cy: '20', r: '2', key: '6kqj1y' }],
  ],
  'file-lock': [
    [
      'path',
      {
        d: 'M4 9.8V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.706.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2h-3',
        key: '1432pc',
      },
    ],
    ['path', { d: 'M14 2v5a1 1 0 0 0 1 1h5', key: 'wfsgrz' }],
    ['path', { d: 'M9 17v-2a2 2 0 0 0-4 0v2', key: '168m41' }],
    ['rect', { width: '8', height: '5', x: '3', y: '17', rx: '1', key: 'o8vfew' }],
  ],
  'file-minus-corner': [
    [
      'path',
      {
        d: 'M20 14V8a2.4 2.4 0 0 0-.706-1.706l-3.588-3.588A2.4 2.4 0 0 0 14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12',
        key: 'l9p8hp',
      },
    ],
    ['path', { d: 'M14 2v5a1 1 0 0 0 1 1h5', key: 'wfsgrz' }],
    ['path', { d: 'M14 18h6', key: '1m8k6r' }],
  ],
  'file-minus': [
    [
      'path',
      {
        d: 'M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z',
        key: '1oefj6',
      },
    ],
    ['path', { d: 'M14 2v5a1 1 0 0 0 1 1h5', key: 'wfsgrz' }],
    ['path', { d: 'M9 15h6', key: 'cctwl0' }],
  ],
  'file-music': [
    [
      'path',
      {
        d: 'M11.65 22H18a2 2 0 0 0 2-2V8a2.4 2.4 0 0 0-.706-1.706l-3.588-3.588A2.4 2.4 0 0 0 14 2H6a2 2 0 0 0-2 2v10.35',
        key: '5ad7z2',
      },
    ],
    ['path', { d: 'M14 2v5a1 1 0 0 0 1 1h5', key: 'wfsgrz' }],
    ['path', { d: 'M8 20v-7l3 1.474', key: '1ggyb9' }],
    ['circle', { cx: '6', cy: '20', r: '2', key: 'j7wjp0' }],
  ],
  'file-output': [
    ['path', { d: 'M14 2v5a1 1 0 0 0 1 1h5', key: 'wfsgrz' }],
    [
      'path',
      {
        d: 'M4 9.344V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.706.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2H6a2 2 0 0 1-1.821-1.172',
        key: 'hjmlc6',
      },
    ],
    ['path', { d: 'm7 12-3 3', key: 'q70h0u' }],
    ['path', { d: 'm7 18-3-3h8', key: 'rnbpjt' }],
  ],
  'file-pen-line': [
    [
      'path',
      {
        d: 'M14.364 13.634a2 2 0 0 0-.506.854l-.837 2.87a.5.5 0 0 0 .62.62l2.87-.837a2 2 0 0 0 .854-.506l4.013-4.009a1 1 0 0 0-3.004-3.004z',
        key: 'ukzhwg',
      },
    ],
    ['path', { d: 'M14.487 7.858A1 1 0 0 1 14 7V2', key: '1klhew' }],
    [
      'path',
      {
        d: 'M20 19.645V20a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l2.516 2.516',
        key: 'rxaxab',
      },
    ],
    ['path', { d: 'M8 18h1', key: '13wk12' }],
  ],
  'file-pen': [
    [
      'path',
      {
        d: 'M12.659 22H18a2 2 0 0 0 2-2V8a2.4 2.4 0 0 0-.706-1.706l-3.588-3.588A2.4 2.4 0 0 0 14 2H6a2 2 0 0 0-2 2v9.34',
        key: 'o6klzx',
      },
    ],
    ['path', { d: 'M14 2v5a1 1 0 0 0 1 1h5', key: 'wfsgrz' }],
    [
      'path',
      {
        d: 'M10.378 12.622a1 1 0 0 1 3 3.003L8.36 20.637a2 2 0 0 1-.854.506l-2.867.837a.5.5 0 0 1-.62-.62l.836-2.869a2 2 0 0 1 .506-.853z',
        key: 'zhnas1',
      },
    ],
  ],
  'file-play': [
    [
      'path',
      {
        d: 'M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z',
        key: '1oefj6',
      },
    ],
    ['path', { d: 'M14 2v5a1 1 0 0 0 1 1h5', key: 'wfsgrz' }],
    [
      'path',
      {
        d: 'M15.033 13.44a.647.647 0 0 1 0 1.12l-4.065 2.352a.645.645 0 0 1-.968-.56v-4.704a.645.645 0 0 1 .967-.56z',
        key: '1tzo1f',
      },
    ],
  ],
  'file-plus-corner': [
    [
      'path',
      {
        d: 'M11.35 22H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.706.706l3.588 3.588A2.4 2.4 0 0 1 20 8v5.35',
        key: '17jvcc',
      },
    ],
    ['path', { d: 'M14 2v5a1 1 0 0 0 1 1h5', key: 'wfsgrz' }],
    ['path', { d: 'M14 19h6', key: 'bvotb8' }],
    ['path', { d: 'M17 16v6', key: '18yu1i' }],
  ],
  'file-plus': [
    [
      'path',
      {
        d: 'M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z',
        key: '1oefj6',
      },
    ],
    ['path', { d: 'M14 2v5a1 1 0 0 0 1 1h5', key: 'wfsgrz' }],
    ['path', { d: 'M9 15h6', key: 'cctwl0' }],
    ['path', { d: 'M12 18v-6', key: '17g6i2' }],
  ],
  'file-question-mark': [
    [
      'path',
      {
        d: 'M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z',
        key: '1oefj6',
      },
    ],
    ['path', { d: 'M9 9.5a3 2.5 0 0 1 6 0c0 2-2 2-3 3.5', key: '1k8m61' }],
    ['path', { d: 'M12 17h.01', key: 'p32p05' }],
  ],
  'file-scan': [
    [
      'path',
      {
        d: 'M20 10V8a2.4 2.4 0 0 0-.706-1.704l-3.588-3.588A2.4 2.4 0 0 0 14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h4.35',
        key: '1cdjst',
      },
    ],
    ['path', { d: 'M14 2v5a1 1 0 0 0 1 1h5', key: 'wfsgrz' }],
    ['path', { d: 'M16 14a2 2 0 0 0-2 2', key: 'ceaadl' }],
    ['path', { d: 'M16 22a2 2 0 0 1-2-2', key: '1wqh5n' }],
    ['path', { d: 'M20 14a2 2 0 0 1 2 2', key: '1ny6zw' }],
    ['path', { d: 'M20 22a2 2 0 0 0 2-2', key: '1l9q4k' }],
  ],
  'file-search-corner': [
    [
      'path',
      {
        d: 'M11.1 22H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.706.706l3.589 3.588A2.4 2.4 0 0 1 20 8v3.25',
        key: 'uh4ikj',
      },
    ],
    ['path', { d: 'M14 2v5a1 1 0 0 0 1 1h5', key: 'wfsgrz' }],
    ['path', { d: 'm21 22-2.88-2.88', key: '9dd25w' }],
    ['circle', { cx: '16', cy: '17', r: '3', key: '11br10' }],
  ],
  'file-search': [
    [
      'path',
      {
        d: 'M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z',
        key: '1oefj6',
      },
    ],
    ['path', { d: 'M14 2v5a1 1 0 0 0 1 1h5', key: 'wfsgrz' }],
    ['circle', { cx: '11.5', cy: '14.5', r: '2.5', key: '1bq0ko' }],
    ['path', { d: 'M13.3 16.3 15 18', key: '2quom7' }],
  ],
  'file-signal': [
    [
      'path',
      {
        d: 'M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z',
        key: '1oefj6',
      },
    ],
    ['path', { d: 'M14 2v5a1 1 0 0 0 1 1h5', key: 'wfsgrz' }],
    ['path', { d: 'M8 15h.01', key: 'a7atzg' }],
    ['path', { d: 'M11.5 13.5a2.5 2.5 0 0 1 0 3', key: '1fccat' }],
    ['path', { d: 'M15 12a5 5 0 0 1 0 6', key: 'ps46cm' }],
  ],
  'file-sliders': [
    [
      'path',
      {
        d: 'M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z',
        key: '1oefj6',
      },
    ],
    ['path', { d: 'M14 2v5a1 1 0 0 0 1 1h5', key: 'wfsgrz' }],
    ['path', { d: 'M8 12h8', key: '1wcyev' }],
    ['path', { d: 'M10 11v2', key: '1s651w' }],
    ['path', { d: 'M8 17h8', key: 'wh5c61' }],
    ['path', { d: 'M14 16v2', key: '12fp5e' }],
  ],
  'file-spreadsheet': [
    [
      'path',
      {
        d: 'M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z',
        key: '1oefj6',
      },
    ],
    ['path', { d: 'M14 2v5a1 1 0 0 0 1 1h5', key: 'wfsgrz' }],
    ['path', { d: 'M8 13h2', key: 'yr2amv' }],
    ['path', { d: 'M14 13h2', key: 'un5t4a' }],
    ['path', { d: 'M8 17h2', key: '2yhykz' }],
    ['path', { d: 'M14 17h2', key: '10kma7' }],
  ],
  'file-stack': [
    ['path', { d: 'M11 21a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1', key: 'likhh7' }],
    ['path', { d: 'M16 16a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1', key: '17ky3x' }],
    [
      'path',
      {
        d: 'M21 6a2 2 0 0 0-.586-1.414l-2-2A2 2 0 0 0 17 2h-3a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1z',
        key: '1hyeo0',
      },
    ],
  ],
  'file-symlink': [
    [
      'path',
      {
        d: 'M4 11V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.706.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h7',
        key: 'huwfnr',
      },
    ],
    ['path', { d: 'M14 2v5a1 1 0 0 0 1 1h5', key: 'wfsgrz' }],
    ['path', { d: 'm10 18 3-3-3-3', key: '18f6ys' }],
  ],
  'file-terminal': [
    [
      'path',
      {
        d: 'M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z',
        key: '1oefj6',
      },
    ],
    ['path', { d: 'M14 2v5a1 1 0 0 0 1 1h5', key: 'wfsgrz' }],
    ['path', { d: 'm8 16 2-2-2-2', key: '10vzyd' }],
    ['path', { d: 'M12 18h4', key: '1wd2n7' }],
  ],
  'file-text-sparkles': [
    ['path', { d: 'M10 9H8', key: 'b1mrlr' }],
    ['path', { d: 'M12.536 22H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8', key: 'd2mf3f' }],
    ['path', { d: 'M13.5 17H8', key: '6723tk' }],
    ['path', { d: 'M15 8a1 1 0 0 1-1-1V2a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8z', key: '1ckgky' }],
    ['path', { d: 'M16 13H8', key: 't4e002' }],
    ['path', { d: 'M18 22v-4', key: 'jxwc6p' }],
    ['path', { d: 'M20 20h-4', key: '183ukg' }],
    ['path', { d: 'M20 8v1.127', key: '9ppz5c' }],
    ['path', { d: 'M21 13v2', key: 'pi2uvm' }],
    ['path', { d: 'M22 14h-2', key: 'jrx26d' }],
  ],
  'file-text': [
    [
      'path',
      {
        d: 'M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z',
        key: '1oefj6',
      },
    ],
    ['path', { d: 'M14 2v5a1 1 0 0 0 1 1h5', key: 'wfsgrz' }],
    ['path', { d: 'M10 9H8', key: 'b1mrlr' }],
    ['path', { d: 'M16 13H8', key: 't4e002' }],
    ['path', { d: 'M16 17H8', key: 'z1uh3a' }],
  ],
  'file-type-corner': [
    [
      'path',
      {
        d: 'M12 22h6a2 2 0 0 0 2-2V8a2.4 2.4 0 0 0-.706-1.706l-3.588-3.588A2.4 2.4 0 0 0 14 2H6a2 2 0 0 0-2 2v6',
        key: '15usau',
      },
    ],
    ['path', { d: 'M14 2v5a1 1 0 0 0 1 1h5', key: 'wfsgrz' }],
    ['path', { d: 'M3 16v-1.5a.5.5 0 0 1 .5-.5h7a.5.5 0 0 1 .5.5V16', key: 's1gz5' }],
    ['path', { d: 'M6 22h2', key: '194x9m' }],
    ['path', { d: 'M7 14v8', key: '11ixej' }],
  ],
  'file-type': [
    [
      'path',
      {
        d: 'M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z',
        key: '1oefj6',
      },
    ],
    ['path', { d: 'M14 2v5a1 1 0 0 0 1 1h5', key: 'wfsgrz' }],
    ['path', { d: 'M11 18h2', key: '12mj7e' }],
    ['path', { d: 'M12 12v6', key: '3ahymv' }],
    ['path', { d: 'M9 13v-.5a.5.5 0 0 1 .5-.5h5a.5.5 0 0 1 .5.5v.5', key: 'qbrxap' }],
  ],
  'file-up': [
    [
      'path',
      {
        d: 'M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z',
        key: '1oefj6',
      },
    ],
    ['path', { d: 'M14 2v5a1 1 0 0 0 1 1h5', key: 'wfsgrz' }],
    ['path', { d: 'M12 12v6', key: '3ahymv' }],
    ['path', { d: 'm15 15-3-3-3 3', key: '15xj92' }],
  ],
  'file-user': [
    [
      'path',
      {
        d: 'M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z',
        key: '1oefj6',
      },
    ],
    ['path', { d: 'M14 2v5a1 1 0 0 0 1 1h5', key: 'wfsgrz' }],
    ['path', { d: 'M16 22a4 4 0 0 0-8 0', key: '7a83pg' }],
    ['circle', { cx: '12', cy: '15', r: '3', key: 'g36mzq' }],
  ],
  'file-video-camera': [
    [
      'path',
      {
        d: 'M4 12V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.706.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2',
        key: 'jrl274',
      },
    ],
    ['path', { d: 'M14 2v5a1 1 0 0 0 1 1h5', key: 'wfsgrz' }],
    ['path', { d: 'm10 17.843 3.033-1.755a.64.64 0 0 1 .967.56v4.704a.65.65 0 0 1-.967.56L10 20.157', key: '17aeo9' }],
    ['rect', { width: '7', height: '6', x: '3', y: '16', rx: '1', key: 's27ndx' }],
  ],
  'file-volume': [
    [
      'path',
      {
        d: 'M4 11.55V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.706.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2h-1.95',
        key: '44gpjv',
      },
    ],
    ['path', { d: 'M14 2v5a1 1 0 0 0 1 1h5', key: 'wfsgrz' }],
    ['path', { d: 'M12 15a5 5 0 0 1 0 6', key: 'oxg87a' }],
    [
      'path',
      {
        d: 'M8 14.502a.5.5 0 0 0-.826-.381l-1.893 1.631a1 1 0 0 1-.651.243H3.5a.5.5 0 0 0-.5.501v3.006a.5.5 0 0 0 .5.501h1.129a1 1 0 0 1 .652.243l1.893 1.633a.5.5 0 0 0 .826-.38z',
        key: '8rtoi1',
      },
    ],
  ],
  'file-x-corner': [
    [
      'path',
      {
        d: 'M11 22H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.706.706l3.588 3.588A2.4 2.4 0 0 1 20 8v5',
        key: '1jo35a',
      },
    ],
    ['path', { d: 'M14 2v5a1 1 0 0 0 1 1h5', key: 'wfsgrz' }],
    ['path', { d: 'm15 17 5 5', key: '36xl1x' }],
    ['path', { d: 'm20 17-5 5', key: 'vdz27y' }],
  ],
  'file-x': [
    [
      'path',
      {
        d: 'M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z',
        key: '1oefj6',
      },
    ],
    ['path', { d: 'M14 2v5a1 1 0 0 0 1 1h5', key: 'wfsgrz' }],
    ['path', { d: 'm14.5 12.5-5 5', key: 'b62r18' }],
    ['path', { d: 'm9.5 12.5 5 5', key: '1rk7el' }],
  ],
  file: [
    [
      'path',
      {
        d: 'M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z',
        key: '1oefj6',
      },
    ],
    ['path', { d: 'M14 2v5a1 1 0 0 0 1 1h5', key: 'wfsgrz' }],
  ],
  files: [
    ['path', { d: 'M15 2h-4a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V8', key: '14sh0y' }],
    ['path', { d: 'M16.706 2.706A2.4 2.4 0 0 0 15 2v5a1 1 0 0 0 1 1h5a2.4 2.4 0 0 0-.706-1.706z', key: '1970lx' }],
    ['path', { d: 'M5 7a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h8a2 2 0 0 0 1.732-1', key: 'l4dndm' }],
  ],
  film: [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['path', { d: 'M7 3v18', key: 'bbkbws' }],
    ['path', { d: 'M3 7.5h4', key: 'zfgn84' }],
    ['path', { d: 'M3 12h18', key: '1i2n21' }],
    ['path', { d: 'M3 16.5h4', key: '1230mu' }],
    ['path', { d: 'M17 3v18', key: 'in4fa5' }],
    ['path', { d: 'M17 7.5h4', key: 'myr1c1' }],
    ['path', { d: 'M17 16.5h4', key: 'go4c1d' }],
  ],
  'fingerprint-pattern': [
    ['path', { d: 'M12 10a2 2 0 0 0-2 2c0 1.02-.1 2.51-.26 4', key: '1nerag' }],
    ['path', { d: 'M14 13.12c0 2.38 0 6.38-1 8.88', key: 'o46ks0' }],
    ['path', { d: 'M17.29 21.02c.12-.6.43-2.3.5-3.02', key: 'ptglia' }],
    ['path', { d: 'M2 12a10 10 0 0 1 18-6', key: 'ydlgp0' }],
    ['path', { d: 'M2 16h.01', key: '1gqxmh' }],
    ['path', { d: 'M21.8 16c.2-2 .131-5.354 0-6', key: 'drycrb' }],
    ['path', { d: 'M5 19.5C5.5 18 6 15 6 12a6 6 0 0 1 .34-2', key: '1tidbn' }],
    ['path', { d: 'M8.65 22c.21-.66.45-1.32.57-2', key: '13wd9y' }],
    ['path', { d: 'M9 6.8a6 6 0 0 1 9 5.2v2', key: '1fr1j5' }],
  ],
  'fire-extinguisher': [
    ['path', { d: 'M15 6.5V3a1 1 0 0 0-1-1h-2a1 1 0 0 0-1 1v3.5', key: 'sqyvz' }],
    ['path', { d: 'M9 18h8', key: 'i7pszb' }],
    ['path', { d: 'M18 3h-3', key: '7idoqj' }],
    ['path', { d: 'M11 3a6 6 0 0 0-6 6v11', key: '1v5je3' }],
    ['path', { d: 'M5 13h4', key: 'svpcxo' }],
    ['path', { d: 'M17 10a4 4 0 0 0-8 0v10a2 2 0 0 0 2 2h4a2 2 0 0 0 2-2Z', key: 'vsjego' }],
  ],
  'fish-off': [
    [
      'path',
      {
        d: 'M18 12.47v.03m0-.5v.47m-.475 5.056A6.7 6.7 0 0 1 15 18c-3.56 0-7.56-2.53-8.5-6 .348-1.28 1.114-2.433 2.121-3.38m3.444-2.088A8.8 8.8 0 0 1 15 6c3.56 0 6.06 2.54 7 6-.309 1.14-.786 2.177-1.413 3.058',
        key: '1qgzkp',
      },
    ],
    [
      'path',
      {
        d: 'M7 10.67C7 8 5.58 5.97 2.73 5.5c-1 1.5-1 5 .23 6.5-1.24 1.5-1.24 5-.23 6.5C5.58 18.03 7 16 7 13.33m7.48-4.372A9.8 9.8 0 0 1 16 6.07m0 11.86a9.8 9.8 0 0 1-1.728-3.618',
        key: 'x6h4gv',
      },
    ],
    [
      'path',
      {
        d: 'm16.01 17.93-.23 1.4A2 2 0 0 1 13.8 21H9.5a5.96 5.96 0 0 0 1.49-3.98M8.53 3h5.27a2 2 0 0 1 1.98 1.67l.23 1.4M2 2l20 20',
        key: '1407gh',
      },
    ],
  ],
  'fish-symbol': [['path', { d: 'M2 16s9-15 20-4C11 23 2 8 2 8', key: 'h4oh4o' }]],
  fish: [
    ['path', { d: 'M6.5 12c.94-3.46 4.94-6 8.5-6s6.06 2.54 7 6c-.94 3.47-3.44 6-7 6s-7.56-2.53-8.5-6', key: 'nrfgdt' }],
    ['path', { d: 'M18 12v.5', key: '18hhni' }],
    ['path', { d: 'M16 17.93a9.77 9.77 0 0 1 0-11.86', key: '16dt7o' }],
    [
      'path',
      {
        d: 'M7 10.67C7 8 5.58 5.97 2.73 5.5c-1 1.5-1 5 .23 6.5-1.24 1.5-1.24 5-.23 6.5C5.58 18.03 7 16 7 13.33',
        key: 'l9di03',
      },
    ],
    ['path', { d: 'M10.46 7.26C10.2 5.88 9.17 4.24 8 3h5.8a2 2 0 0 1 1.98 1.67l.23 1.4', key: '1kjonw' }],
    ['path', { d: 'm16.01 17.93-.23 1.4A2 2 0 0 1 13.8 21H9.5a5.96 5.96 0 0 0 1.49-3.98', key: '1zlm23' }],
  ],
  'fishing-hook': [
    ['path', { d: 'm17.586 11.414-5.93 5.93a1 1 0 0 1-8-8l3.137-3.137a.707.707 0 0 1 1.207.5V10', key: '157y8s' }],
    ['path', { d: 'M20.414 8.586 22 7', key: '5g2s34' }],
    ['circle', { cx: '19', cy: '10', r: '2', key: '7363ft' }],
  ],
  'fishing-rod': [
    ['path', { d: 'M4 11h1', key: '13eipc' }],
    ['path', { d: 'M8 15a2 2 0 0 1-4 0V3a1 1 0 0 1 1-1h.5C14 2 20 9 20 18v4', key: '1hs3im' }],
    ['circle', { cx: '18', cy: '18', r: '2', key: '1emm8v' }],
  ],
  'flag-off': [
    ['path', { d: 'M16 16c-3 0-5-2-8-2a6 6 0 0 0-4 1.528', key: '1q158e' }],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
    ['path', { d: 'M4 22V4', key: '1plyxx' }],
    ['path', { d: 'M7.656 2H8c3 0 5 2 7.333 2q2 0 3.067-.8A1 1 0 0 1 20 4v10.347', key: 'xj1b71' }],
  ],
  'flag-triangle-left': [
    ['path', { d: 'M18 22V2.8a.8.8 0 0 0-1.17-.71L5.45 7.78a.8.8 0 0 0 0 1.44L18 15.5', key: 'rbbtmw' }],
  ],
  'flag-triangle-right': [
    ['path', { d: 'M6 22V2.8a.8.8 0 0 1 1.17-.71l11.38 5.69a.8.8 0 0 1 0 1.44L6 15.5', key: 'kfjsu0' }],
  ],
  flag: [
    [
      'path',
      {
        d: 'M4 22V4a1 1 0 0 1 .4-.8A6 6 0 0 1 8 2c3 0 5 2 7.333 2q2 0 3.067-.8A1 1 0 0 1 20 4v10a1 1 0 0 1-.4.8A6 6 0 0 1 16 16c-3 0-5-2-8-2a6 6 0 0 0-4 1.528',
        key: '1jaruq',
      },
    ],
  ],
  'flame-kindling': [
    [
      'path',
      {
        d: 'M12 2c1 3 2.5 3.5 3.5 4.5A5 5 0 0 1 17 10a5 5 0 1 1-10 0c0-.3 0-.6.1-.9a2 2 0 1 0 3.3-2C8 4.5 11 2 12 2',
        key: 'r4hbhq',
      },
    ],
    ['path', { d: 'm5 22 14-4', key: '1brv4h' }],
    ['path', { d: 'm5 18 14 4', key: 'lgyyje' }],
  ],
  flame: [
    [
      'path',
      {
        d: 'M12 3q1 4 4 6.5t3 5.5a1 1 0 0 1-14 0 5 5 0 0 1 1-3 1 1 0 0 0 5 0c0-2-1.5-3-1.5-5q0-2 2.5-4',
        key: '1slcih',
      },
    ],
  ],
  'flashlight-off': [
    ['path', { d: 'M11.652 6H18', key: 'voqkpr' }],
    ['path', { d: 'M12 13v1', key: '176q98' }],
    [
      'path',
      { d: 'M16 16v4a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2v-8a4 4 0 0 0-.8-2.4l-.6-.8A3 3 0 0 1 6 7V6', key: 'dzyf92' },
    ],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
    ['path', { d: 'M7.649 2H17a1 1 0 0 1 1 1v4a3 3 0 0 1-.6 1.8l-.6.8a4 4 0 0 0-.55 1.007', key: '1hvcfn' }],
  ],
  flashlight: [
    ['path', { d: 'M12 13v1', key: '176q98' }],
    [
      'path',
      {
        d: 'M17 2a1 1 0 0 1 1 1v4a3 3 0 0 1-.6 1.8l-.6.8A4 4 0 0 0 16 12v8a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2v-8a4 4 0 0 0-.8-2.4l-.6-.8A3 3 0 0 1 6 7V3a1 1 0 0 1 1-1z',
        key: '5e324m',
      },
    ],
    ['path', { d: 'M6 6h12', key: 'n6hhss' }],
  ],
  'flask-conical-off': [
    ['path', { d: 'M10 2v2.343', key: '15t272' }],
    ['path', { d: 'M14 2v6.343', key: 'sxr80q' }],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
    ['path', { d: 'M20 20a2 2 0 0 1-2 2H6a2 2 0 0 1-1.755-2.96l5.227-9.563', key: 'k0duyd' }],
    ['path', { d: 'M6.453 15H15', key: '1f0z33' }],
    ['path', { d: 'M8.5 2h7', key: 'csnxdl' }],
  ],
  'flask-conical': [
    [
      'path',
      {
        d: 'M14 2v6a2 2 0 0 0 .245.96l5.51 10.08A2 2 0 0 1 18 22H6a2 2 0 0 1-1.755-2.96l5.51-10.08A2 2 0 0 0 10 8V2',
        key: '18mbvz',
      },
    ],
    ['path', { d: 'M6.453 15h11.094', key: '3shlmq' }],
    ['path', { d: 'M8.5 2h7', key: 'csnxdl' }],
  ],
  'flask-round': [
    ['path', { d: 'M10 2v6.292a7 7 0 1 0 4 0V2', key: '1s42pc' }],
    ['path', { d: 'M5 15h14', key: 'm0yey3' }],
    ['path', { d: 'M8.5 2h7', key: 'csnxdl' }],
  ],
  'flower-2': [
    [
      'path',
      {
        d: 'M12 5a3 3 0 1 1 3 3m-3-3a3 3 0 1 0-3 3m3-3v1M9 8a3 3 0 1 0 3 3M9 8h1m5 0a3 3 0 1 1-3 3m3-3h-1m-2 3v-1',
        key: '3pnvol',
      },
    ],
    ['circle', { cx: '12', cy: '8', r: '2', key: '1822b1' }],
    ['path', { d: 'M12 10v12', key: '6ubwww' }],
    ['path', { d: 'M12 22c4.2 0 7-1.667 7-5-4.2 0-7 1.667-7 5', key: '1ekthu' }],
    ['path', { d: 'M12 22c-4.2 0-7-1.667-7-5 4.2 0 7 1.667 7 5', key: 'i9nrne' }],
  ],
  flower: [
    ['circle', { cx: '12', cy: '12', r: '3', key: '1v7zrd' }],
    [
      'path',
      {
        d: 'M12 16.5A4.5 4.5 0 1 1 7.5 12 4.5 4.5 0 1 1 12 7.5a4.5 4.5 0 1 1 4.5 4.5 4.5 4.5 0 1 1-4.5 4.5',
        key: '14wa3c',
      },
    ],
    ['path', { d: 'M12 7.5V9', key: '1oy5b0' }],
    ['path', { d: 'M7.5 12H9', key: 'eltsq1' }],
    ['path', { d: 'M16.5 12H15', key: 'vk5kw4' }],
    ['path', { d: 'M12 16.5V15', key: 'k7eayi' }],
    ['path', { d: 'm8 8 1.88 1.88', key: 'nxy4qf' }],
    ['path', { d: 'M14.12 9.88 16 8', key: '1lst6k' }],
    ['path', { d: 'm8 16 1.88-1.88', key: 'h2eex1' }],
    ['path', { d: 'M14.12 14.12 16 16', key: 'uqkrx3' }],
  ],
  focus: [
    ['circle', { cx: '12', cy: '12', r: '3', key: '1v7zrd' }],
    ['path', { d: 'M3 7V5a2 2 0 0 1 2-2h2', key: 'aa7l1z' }],
    ['path', { d: 'M17 3h2a2 2 0 0 1 2 2v2', key: '4qcy5o' }],
    ['path', { d: 'M21 17v2a2 2 0 0 1-2 2h-2', key: '6vwrx8' }],
    ['path', { d: 'M7 21H5a2 2 0 0 1-2-2v-2', key: 'ioqczr' }],
  ],
  'folder-archive': [
    ['circle', { cx: '15', cy: '19', r: '2', key: 'u2pros' }],
    [
      'path',
      {
        d: 'M20.9 19.8A2 2 0 0 0 22 18V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h5.1',
        key: '1jj40k',
      },
    ],
    ['path', { d: 'M15 11v-1', key: 'cntcp' }],
    ['path', { d: 'M15 17v-2', key: '1279jj' }],
  ],
  'folder-bookmark': [
    [
      'path',
      {
        d: 'M12 6v7.751a.25.25 0 0 0 .407.195l2.28-1.834a.5.5 0 0 1 .627 0l2.28 1.834a.25.25 0 0 0 .406-.195V6',
        key: '1o1xc4',
      },
    ],
    [
      'path',
      {
        d: 'M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2z',
        key: '1u1bxd',
      },
    ],
  ],
  'folder-check': [
    [
      'path',
      {
        d: 'M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z',
        key: '1kt360',
      },
    ],
    ['path', { d: 'm9 13 2 2 4-4', key: '6343dt' }],
  ],
  'folder-clock': [
    ['path', { d: 'M17 15.5v1.7l1 .625', key: '100ewj' }],
    [
      'path',
      {
        d: 'M8.512 20H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H20a2 2 0 0 1 2 2v1.516',
        key: '4sdjab',
      },
    ],
    ['circle', { cx: '17', cy: '17', r: '5', key: '1op1d2' }],
  ],
  'folder-closed': [
    [
      'path',
      {
        d: 'M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z',
        key: '1kt360',
      },
    ],
    ['path', { d: 'M2 10h20', key: '1ir3d8' }],
  ],
  'folder-code': [
    ['path', { d: 'M10 10.5 8 13l2 2.5', key: 'm4t9c1' }],
    ['path', { d: 'm14 10.5 2 2.5-2 2.5', key: '14w2eb' }],
    [
      'path',
      {
        d: 'M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2z',
        key: '1u1bxd',
      },
    ],
  ],
  'folder-cog': [
    [
      'path',
      {
        d: 'M10.3 20H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.98a2 2 0 0 1 1.69.9l.66 1.2A2 2 0 0 0 12 6h8a2 2 0 0 1 2 2v3.3',
        key: '128dxu',
      },
    ],
    ['path', { d: 'm14.305 19.53.923-.382', key: '3m78fa' }],
    ['path', { d: 'm15.228 16.852-.923-.383', key: 'npixar' }],
    ['path', { d: 'm16.852 15.228-.383-.923', key: '5xggr7' }],
    ['path', { d: 'm16.852 20.772-.383.924', key: 'dpfhf9' }],
    ['path', { d: 'm19.148 15.228.383-.923', key: '1reyyz' }],
    ['path', { d: 'm19.53 21.696-.382-.924', key: '1goivc' }],
    ['path', { d: 'm20.772 16.852.924-.383', key: 'htqkph' }],
    ['path', { d: 'm20.772 19.148.924.383', key: '9w9pjp' }],
    ['circle', { cx: '18', cy: '18', r: '3', key: '1xkwt0' }],
  ],
  'folder-dot': [
    [
      'path',
      {
        d: 'M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2',
        key: 'bu7ocb',
      },
    ],
    ['circle', { cx: '12', cy: '13', r: '1', key: '49l61u' }],
  ],
  'folder-down': [
    [
      'path',
      {
        d: 'M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z',
        key: '1kt360',
      },
    ],
    ['path', { d: 'M12 10v6', key: '1bos4e' }],
    ['path', { d: 'm15 13-3 3-3-3', key: '6j2sf0' }],
  ],
  'folder-git-2': [
    ['path', { d: 'M18 19a5 5 0 0 1-5-5v8', key: 'sz5oeg' }],
    [
      'path',
      {
        d: 'M9 20H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H20a2 2 0 0 1 2 2v5',
        key: '1w6njk',
      },
    ],
    ['circle', { cx: '13', cy: '12', r: '2', key: '1j92g6' }],
    ['circle', { cx: '20', cy: '19', r: '2', key: '1obnsp' }],
  ],
  'folder-git': [
    ['circle', { cx: '12', cy: '13', r: '2', key: '1c1ljs' }],
    [
      'path',
      {
        d: 'M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z',
        key: '1kt360',
      },
    ],
    ['path', { d: 'M14 13h3', key: '1dgedf' }],
    ['path', { d: 'M7 13h3', key: '1pygq7' }],
  ],
  'folder-heart': [
    [
      'path',
      {
        d: 'M10.638 20H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H20a2 2 0 0 1 2 2v3.417',
        key: '10r6g4',
      },
    ],
    [
      'path',
      {
        d: 'M14.62 18.8A2.25 2.25 0 1 1 18 15.836a2.25 2.25 0 1 1 3.38 2.966l-2.626 2.856a.998.998 0 0 1-1.507 0z',
        key: '15cy7q',
      },
    ],
  ],
  'folder-input': [
    ['path', { d: 'M2 13h8', key: 'e3bqtz' }],
    [
      'path',
      {
        d: 'M2 9V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H20a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-1',
        key: 'fm4g5t',
      },
    ],
    ['path', { d: 'm7 16 3-3-3-3', key: 'x3q88a' }],
  ],
  'folder-kanban': [
    [
      'path',
      {
        d: 'M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2',
        key: 'bu7ocb',
      },
    ],
    ['path', { d: 'M8 10v4', key: 'tgpxqk' }],
    ['path', { d: 'M12 10v2', key: 'hh53o1' }],
    ['path', { d: 'M16 10v6', key: '1d6xys' }],
  ],
  'folder-key': [
    [
      'path',
      {
        d: 'M13 20H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H20a2 2 0 0 1 2 2v1.36',
        key: '1shsnm',
      },
    ],
    ['path', { d: 'M19 12v6', key: 'kflna4' }],
    ['path', { d: 'M19 14h2', key: 'wp2qbk' }],
    ['circle', { cx: '19', cy: '20', r: '2', key: '1jfyz6' }],
  ],
  'folder-lock': [
    ['rect', { width: '8', height: '5', x: '14', y: '17', rx: '1', key: '19aais' }],
    [
      'path',
      {
        d: 'M10 20H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H20a2 2 0 0 1 2 2v2.5',
        key: '1w6v7t',
      },
    ],
    ['path', { d: 'M20 17v-2a2 2 0 1 0-4 0v2', key: 'pwaxnr' }],
  ],
  'folder-minus': [
    ['path', { d: 'M9 13h6', key: '1uhe8q' }],
    [
      'path',
      {
        d: 'M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z',
        key: '1kt360',
      },
    ],
  ],
  'folder-network': [
    ['path', { d: 'M12 14v4', key: '1thi36' }],
    [
      'path',
      {
        d: 'M17 4a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h2.5a1.5 1.5 0 0 1 1.2.6l.6.8a1.5 1.5 0 0 0 1.2.6z',
        key: 'l1xwu8',
      },
    ],
    ['path', { d: 'M21 20h-7', key: '1766px' }],
    ['path', { d: 'M3 20h7', key: '3sfpi1' }],
    ['circle', { cx: '12', cy: '20', r: '2', key: '144qzu' }],
  ],
  'folder-open-dot': [
    [
      'path',
      {
        d: 'm6 14 1.45-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.55 6a2 2 0 0 1-1.94 1.5H4a2 2 0 0 1-2-2V5c0-1.1.9-2 2-2h3.93a2 2 0 0 1 1.66.9l.82 1.2a2 2 0 0 0 1.66.9H18a2 2 0 0 1 2 2v2',
        key: '1nmvlm',
      },
    ],
    ['circle', { cx: '14', cy: '15', r: '1', key: '1gm4qj' }],
  ],
  'folder-open': [
    [
      'path',
      {
        d: 'm6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2',
        key: 'usdka0',
      },
    ],
  ],
  'folder-output': [
    ['path', { d: 'M2 13h8', key: 'e3bqtz' }],
    [
      'path',
      {
        d: 'M2 7.37V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H20a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-1.796-1',
        key: '1a258j',
      },
    ],
    ['path', { d: 'm5 10-3 3 3 3', key: '1r8ie0' }],
  ],
  'folder-pen': [
    [
      'path',
      {
        d: 'M2 11.5V5a2 2 0 0 1 2-2h3.9c.7 0 1.3.3 1.7.9l.8 1.2c.4.6 1 .9 1.7.9H20a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-9.5',
        key: 'a8xqs0',
      },
    ],
    [
      'path',
      {
        d: 'M11.378 13.626a1 1 0 1 0-3.004-3.004l-5.01 5.012a2 2 0 0 0-.506.854l-.837 2.87a.5.5 0 0 0 .62.62l2.87-.837a2 2 0 0 0 .854-.506z',
        key: '1saktj',
      },
    ],
  ],
  'folder-plus-corner': [
    ['path', { d: 'M16 17h6', key: '1ook5g' }],
    ['path', { d: 'M19 14v6', key: '1ckrd5' }],
    [
      'path',
      {
        d: 'M22 11.354V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h9.354',
        key: '70beeu',
      },
    ],
  ],
  'folder-plus': [
    ['path', { d: 'M12 10v6', key: '1bos4e' }],
    ['path', { d: 'M9 13h6', key: '1uhe8q' }],
    [
      'path',
      {
        d: 'M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z',
        key: '1kt360',
      },
    ],
  ],
  'folder-root': [
    [
      'path',
      {
        d: 'M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2',
        key: 'bu7ocb',
      },
    ],
    ['circle', { cx: '12', cy: '13', r: '2', key: '1c1ljs' }],
    ['path', { d: 'M12 15v5', key: '11xva1' }],
  ],
  'folder-search-2': [
    ['circle', { cx: '11.5', cy: '12.5', r: '2.5', key: '1ea5ju' }],
    [
      'path',
      {
        d: 'M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z',
        key: '1kt360',
      },
    ],
    ['path', { d: 'M13.3 14.3 15 16', key: '1y4v1n' }],
  ],
  'folder-search': [
    [
      'path',
      {
        d: 'M10.7 20H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H20a2 2 0 0 1 2 2v4.1',
        key: '1bw5m7',
      },
    ],
    ['path', { d: 'm21 21-1.9-1.9', key: '1g2n9r' }],
    ['circle', { cx: '17', cy: '17', r: '3', key: '18b49y' }],
  ],
  'folder-symlink': [
    [
      'path',
      {
        d: 'M2 9.35V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H20a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h7',
        key: 'y8kt7d',
      },
    ],
    ['path', { d: 'm8 16 3-3-3-3', key: 'rlqrt1' }],
  ],
  'folder-sync': [
    [
      'path',
      {
        d: 'M9 20H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H20a2 2 0 0 1 2 2v.5',
        key: '1dkoa9',
      },
    ],
    ['path', { d: 'M12 10v4h4', key: '1czhmt' }],
    ['path', { d: 'm12 14 1.535-1.605a5 5 0 0 1 8 1.5', key: 'lvuxfi' }],
    ['path', { d: 'M22 22v-4h-4', key: '1ewp4q' }],
    ['path', { d: 'm22 18-1.535 1.605a5 5 0 0 1-8-1.5', key: '14ync0' }],
  ],
  'folder-tree': [
    [
      'path',
      {
        d: 'M20 10a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1h-2.5a1 1 0 0 1-.8-.4l-.9-1.2A1 1 0 0 0 15 3h-2a1 1 0 0 0-1 1v5a1 1 0 0 0 1 1Z',
        key: 'hod4my',
      },
    ],
    [
      'path',
      {
        d: 'M20 21a1 1 0 0 0 1-1v-3a1 1 0 0 0-1-1h-2.9a1 1 0 0 1-.88-.55l-.42-.85a1 1 0 0 0-.92-.6H13a1 1 0 0 0-1 1v5a1 1 0 0 0 1 1Z',
        key: 'w4yl2u',
      },
    ],
    ['path', { d: 'M3 5a2 2 0 0 0 2 2h3', key: 'f2jnh7' }],
    ['path', { d: 'M3 3v13a2 2 0 0 0 2 2h3', key: 'k8epm1' }],
  ],
  'folder-up': [
    [
      'path',
      {
        d: 'M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z',
        key: '1kt360',
      },
    ],
    ['path', { d: 'M12 10v6', key: '1bos4e' }],
    ['path', { d: 'm9 13 3-3 3 3', key: '1pxg3c' }],
  ],
  'folder-user': [
    [
      'path',
      {
        d: 'M10.254 20H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H20a2 2 0 0 1 2 2v1.255',
        key: 'w0ogrj',
      },
    ],
    ['path', { d: 'M22 22a4 4 0 0 0-8 0', key: '17r3y1' }],
    ['circle', { cx: '18', cy: '15', r: '3', key: 'gjjjvw' }],
  ],
  'folder-users': [
    [
      'path',
      {
        d: 'M5.254 20H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H20a2 2 0 0 1 2 2v1.255',
        key: '13938r',
      },
    ],
    ['circle', { cx: '13', cy: '15', r: '3', key: 'n2jvxj' }],
    ['path', { d: 'M17 22a4 4 0 0 0-8 0', key: '1q7oy8' }],
    ['path', { d: 'M22 22a4 4 0 0 0-1.76-3.314 1 1 0 0 1-.14-1.543 3 3 0 0 0-.6-4.741', key: '2w4p5w' }],
  ],
  'folder-x': [
    [
      'path',
      {
        d: 'M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z',
        key: '1kt360',
      },
    ],
    ['path', { d: 'm9.5 10.5 5 5', key: 'ra9qjz' }],
    ['path', { d: 'm14.5 10.5-5 5', key: 'l2rkpq' }],
  ],
  folder: [
    [
      'path',
      {
        d: 'M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z',
        key: '1kt360',
      },
    ],
  ],
  folders: [
    [
      'path',
      {
        d: 'M20 5a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h2.5a1.5 1.5 0 0 1 1.2.6l.6.8a1.5 1.5 0 0 0 1.2.6z',
        key: 'a4852j',
      },
    ],
    ['path', { d: 'M3 8.268a2 2 0 0 0-1 1.738V19a2 2 0 0 0 2 2h11a2 2 0 0 0 1.732-1', key: 'yxbcw3' }],
  ],
  'football-helmet': [
    [
      'path',
      {
        d: 'M11 13a3 3 0 0 1 3-3h6.577c.632 0 1.107-.582.906-1.181A10 10 0 1 0 4.797 18.936 3.63 3.63 0 0 0 11 16.368z',
        key: 'unvt5r',
      },
    ],
    ['path', { d: 'M11 14h9a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2 5 5 0 0 1-5-5v-3', key: '7rybg5' }],
    ['path', { d: 'M22 18H10.7', key: '1m4mh9' }],
    ['path', { d: 'M7 14h.01', key: '1qa3f1' }],
  ],
  football: [
    ['path', { d: 'm12 7.055-4.703 3.417-2.905-.944', key: '1rva88' }],
    ['path', { d: 'm15.651 21.312 1.051-2.84-1.795-2.471 1.797-5.53L12 7.056V4', key: 'oymqbj' }],
    ['path', { d: 'm16.702 18.472 3.026-.122', key: '10uc6d' }],
    ['path', { d: 'm16.704 10.472 2.905-.944.819-2.915', key: '14r9k2' }],
    ['path', { d: 'm19.609 9.528 2.376 1.877', key: '570ctr' }],
    ['path', { d: 'm3.573 6.612.819 2.916-2.376 1.877', key: '12gu6o' }],
    ['path', { d: 'M7.297 10.472 9.094 16h5.813', key: 'ogvr48' }],
    ['path', { d: 'm8.35 21.312-1.052-2.84-3.026-.122', key: 'j89cxg' }],
    ['path', { d: 'm9.094 16-1.796 2.472', key: '1pxvei' }],
    ['path', { d: 'M9.48 2.32 12 4l2.52-1.68', key: '2a7oy5' }],
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
  ],
  footprints: [
    [
      'path',
      {
        d: 'M4 16v-2.38C4 11.5 2.97 10.5 3 8c.03-2.72 1.49-6 4.5-6C9.37 2 10 3.8 10 5.5c0 3.11-2 5.66-2 8.68V16a2 2 0 1 1-4 0',
        key: '1vh1yy',
      },
    ],
    [
      'path',
      {
        d: 'M20 20v-2.38c0-2.12 1.03-3.12 1-5.62-.03-2.72-1.49-6-4.5-6C14.63 6 14 7.8 14 9.5c0 3.11 2 5.66 2 8.68V20a2 2 0 1 0 4 0',
        key: 'daeax6',
      },
    ],
    ['path', { d: 'M16 17h4', key: '1dejxt' }],
    ['path', { d: 'M4 13h4', key: '1bwh8b' }],
  ],
  forklift: [
    ['path', { d: 'M12 12H5a2 2 0 0 0-2 2v5', key: '7zsz91' }],
    ['path', { d: 'M15 19h7', key: '1askl3' }],
    ['path', { d: 'M16 19V2', key: '1gf9nk' }],
    ['path', { d: 'M6 12V7a2 2 0 0 1 2-2h2.172a2 2 0 0 1 1.414.586l3.828 3.828A2 2 0 0 1 16 10.828', key: 'enx9tf' }],
    ['path', { d: 'M7 19h4', key: 'fumhkk' }],
    ['circle', { cx: '13', cy: '19', r: '2', key: 'wjnkru' }],
    ['circle', { cx: '5', cy: '19', r: '2', key: 'v8kfzx' }],
  ],
  form: [
    ['path', { d: 'M4 14h6', key: '77gv2w' }],
    ['path', { d: 'M4 2h10', key: 'a2b314' }],
    ['rect', { x: '4', y: '18', width: '16', height: '4', rx: '1', key: 'sybzq6' }],
    ['rect', { x: '4', y: '6', width: '16', height: '4', rx: '1', key: '1osc9e' }],
  ],
  forward: [
    ['path', { d: 'm15 17 5-5-5-5', key: 'nf172w' }],
    ['path', { d: 'M4 18v-2a4 4 0 0 1 4-4h12', key: 'jmiej9' }],
  ],
  frame: [
    ['line', { x1: '22', x2: '2', y1: '6', y2: '6', key: '15w7dq' }],
    ['line', { x1: '22', x2: '2', y1: '18', y2: '18', key: '1ip48p' }],
    ['line', { x1: '6', x2: '6', y1: '2', y2: '22', key: 'a2lnyx' }],
    ['line', { x1: '18', x2: '18', y1: '2', y2: '22', key: '8vb6jd' }],
  ],
  fuel: [
    ['path', { d: 'M14 13h2a2 2 0 0 1 2 2v2a2 2 0 0 0 4 0v-6.998a2 2 0 0 0-.59-1.42L18 5', key: '1wtuz0' }],
    ['path', { d: 'M14 21V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v16', key: 'e09ifn' }],
    ['path', { d: 'M2 21h13', key: '1x0fut' }],
    ['path', { d: 'M3 9h11', key: '1p7c0w' }],
  ],
  fullscreen: [
    ['path', { d: 'M3 7V5a2 2 0 0 1 2-2h2', key: 'aa7l1z' }],
    ['path', { d: 'M17 3h2a2 2 0 0 1 2 2v2', key: '4qcy5o' }],
    ['path', { d: 'M21 17v2a2 2 0 0 1-2 2h-2', key: '6vwrx8' }],
    ['path', { d: 'M7 21H5a2 2 0 0 1-2-2v-2', key: 'ioqczr' }],
    ['rect', { width: '10', height: '8', x: '7', y: '8', rx: '1', key: 'vys8me' }],
  ],
  'funnel-plus': [
    [
      'path',
      {
        d: 'M13.354 3H3a1 1 0 0 0-.742 1.67l7.225 7.989A2 2 0 0 1 10 14v6a1 1 0 0 0 .553.895l2 1A1 1 0 0 0 14 21v-7a2 2 0 0 1 .517-1.341l1.218-1.348',
        key: '8mvsmf',
      },
    ],
    ['path', { d: 'M16 6h6', key: '1dogtp' }],
    ['path', { d: 'M19 3v6', key: '1ytpjt' }],
  ],
  'funnel-x': [
    [
      'path',
      {
        d: 'M12.531 3H3a1 1 0 0 0-.742 1.67l7.225 7.989A2 2 0 0 1 10 14v6a1 1 0 0 0 .553.895l2 1A1 1 0 0 0 14 21v-7a2 2 0 0 1 .517-1.341l.427-.473',
        key: 'ol2ft2',
      },
    ],
    ['path', { d: 'm16.5 3.5 5 5', key: '15e6fa' }],
    ['path', { d: 'm21.5 3.5-5 5', key: 'm0lwru' }],
  ],
  funnel: [
    [
      'path',
      {
        d: 'M10 20a1 1 0 0 0 .553.895l2 1A1 1 0 0 0 14 21v-7a2 2 0 0 1 .517-1.341L21.74 4.67A1 1 0 0 0 21 3H3a1 1 0 0 0-.742 1.67l7.225 7.989A2 2 0 0 1 10 14z',
        key: 'sc7q7i',
      },
    ],
  ],
  galaxy: [
    [
      'path',
      {
        d: 'M16.005 15.108a5.041 6.52 28.25 0 0-8.008-6.217 5.041 6.52 28.25 0 0 8.008 6.217A11.884 7.288-60.76 0 1 4.029 7.001',
        key: '144qa1',
      },
    ],
    ['path', { d: 'M17 21h.01', key: '1yigvh' }],
    ['path', { d: 'M7 3h.01', key: 'we4yfo' }],
    ['path', { d: 'M7.997 8.891a11.885 7.288-60.756 0 1 11.977 8.107', key: '146mn3' }],
    ['circle', { cx: '12', cy: '12', r: '1', fill: 'currentColor', key: '1t76vf' }],
  ],
  'gallery-horizontal-end': [
    ['path', { d: 'M2 7v10', key: 'a2pl2d' }],
    ['path', { d: 'M6 5v14', key: '1kq3d7' }],
    ['rect', { width: '12', height: '18', x: '10', y: '3', rx: '2', key: '13i7bc' }],
  ],
  'gallery-horizontal': [
    ['path', { d: 'M2 3v18', key: 'pzttux' }],
    ['rect', { width: '12', height: '18', x: '6', y: '3', rx: '2', key: 'btr8bg' }],
    ['path', { d: 'M22 3v18', key: '6jf3v' }],
  ],
  'gallery-thumbnails': [
    ['rect', { width: '18', height: '14', x: '3', y: '3', rx: '2', key: '74y24f' }],
    ['path', { d: 'M4 21h1', key: '16zlid' }],
    ['path', { d: 'M9 21h1', key: '15o7lz' }],
    ['path', { d: 'M14 21h1', key: 'v9vybs' }],
    ['path', { d: 'M19 21h1', key: 'edywat' }],
  ],
  'gallery-vertical-end': [
    ['path', { d: 'M7 2h10', key: 'nczekb' }],
    ['path', { d: 'M5 6h14', key: 'u2x4p' }],
    ['rect', { width: '18', height: '12', x: '3', y: '10', rx: '2', key: 'l0tzu3' }],
  ],
  'gallery-vertical': [
    ['path', { d: 'M3 2h18', key: '15qxfx' }],
    ['rect', { width: '18', height: '12', x: '3', y: '6', rx: '2', key: '1439r6' }],
    ['path', { d: 'M3 22h18', key: '8prr45' }],
  ],
  'gamepad-2': [
    ['line', { x1: '6', x2: '10', y1: '11', y2: '11', key: '1gktln' }],
    ['line', { x1: '8', x2: '8', y1: '9', y2: '13', key: 'qnk9ow' }],
    ['line', { x1: '15', x2: '15.01', y1: '12', y2: '12', key: 'krot7o' }],
    ['line', { x1: '18', x2: '18.01', y1: '10', y2: '10', key: '1lcuu1' }],
    [
      'path',
      {
        d: 'M17.32 5H6.68a4 4 0 0 0-3.978 3.59l-.017.152C2.604 9.416 2 14.456 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.414-1.414A2 2 0 0 1 9.828 16h4.344a2 2 0 0 1 1.414.586L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.545-.604-6.584-.685-7.258q-.01-.075-.017-.151A4 4 0 0 0 17.32 5',
        key: 'lku51s',
      },
    ],
  ],
  'gamepad-directional': [
    [
      'path',
      {
        d: 'M11.146 15.854a1.207 1.207 0 0 1 1.708 0l1.56 1.56A2 2 0 0 1 15 18.828V21a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1v-2.172a2 2 0 0 1 .586-1.414z',
        key: '1re2og',
      },
    ],
    [
      'path',
      {
        d: 'M18.828 15a2 2 0 0 1-1.414-.586l-1.56-1.56a1.207 1.207 0 0 1 0-1.708l1.56-1.56A2 2 0 0 1 18.828 9H21a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1z',
        key: '1pchrj',
      },
    ],
    [
      'path',
      {
        d: 'M6.586 14.414A2 2 0 0 1 5.172 15H3a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1h2.172a2 2 0 0 1 1.414.586l1.56 1.56a1.207 1.207 0 0 1 0 1.708z',
        key: '16mt4c',
      },
    ],
    [
      'path',
      {
        d: 'M9 3a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2.172a2 2 0 0 1-.586 1.414l-1.56 1.56a1.207 1.207 0 0 1-1.708 0l-1.56-1.56A2 2 0 0 1 9 5.172z',
        key: '19ox6c',
      },
    ],
  ],
  gamepad: [
    ['line', { x1: '6', x2: '10', y1: '12', y2: '12', key: '161bw2' }],
    ['line', { x1: '8', x2: '8', y1: '10', y2: '14', key: '1i6ji0' }],
    ['line', { x1: '15', x2: '15.01', y1: '13', y2: '13', key: 'dqpgro' }],
    ['line', { x1: '18', x2: '18.01', y1: '11', y2: '11', key: 'meh2c' }],
    ['rect', { width: '20', height: '12', x: '2', y: '6', rx: '2', key: '9lu3g6' }],
  ],
  'gap-horizontal': [
    ['path', { d: 'M12 2v2', key: 'tus03m' }],
    ['path', { d: 'M12 8v2', key: '1woqiv' }],
    ['path', { d: 'M12 14v2', key: '8jcxud' }],
    ['path', { d: 'M12 20v2', key: '1lh1kg' }],
    ['path', { d: 'M21 3h-3a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h3', key: 'sixnkk' }],
    ['path', { d: 'M3 3h3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H3', key: 'z694kp' }],
  ],
  'gap-vertical': [
    ['path', { d: 'M2 12h2', key: '1t8f8n' }],
    ['path', { d: 'M8 12h2', key: 'f27al2' }],
    ['path', { d: 'M14 12h2', key: '5yx4ln' }],
    ['path', { d: 'M20 12h2', key: '1q8mjw' }],
    ['path', { d: 'M3 21v-3a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v3', key: 'mbp45m' }],
    ['path', { d: 'M3 3v3a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V3', key: 'kci8nr' }],
  ],
  gauge: [
    ['path', { d: 'm12 14 4-4', key: '9kzdfg' }],
    ['path', { d: 'M3.34 19a10 10 0 1 1 17.32 0', key: '19p75a' }],
  ],
  gavel: [
    ['path', { d: 'm14 13-8.381 8.38a1 1 0 0 1-3.001-3l8.384-8.381', key: 'pgg06f' }],
    ['path', { d: 'm16 16 6-6', key: 'vzrcl6' }],
    ['path', { d: 'm21.5 10.5-8-8', key: 'a17d9x' }],
    ['path', { d: 'm8 8 6-6', key: '18bi4p' }],
    ['path', { d: 'm8.5 7.5 8 8', key: '1oyaui' }],
  ],
  gem: [
    ['path', { d: 'M10.5 3 8 9l4 13 4-13-2.5-6', key: 'b3dvk1' }],
    [
      'path',
      {
        d: 'M17 3a2 2 0 0 1 1.6.8l3 4a2 2 0 0 1 .013 2.382l-7.99 10.986a2 2 0 0 1-3.247 0l-7.99-10.986A2 2 0 0 1 2.4 7.8l2.998-3.997A2 2 0 0 1 7 3z',
        key: '7w4byz',
      },
    ],
    ['path', { d: 'M2 9h20', key: '16fsjt' }],
  ],
  'georgian-lari': [
    ['path', { d: 'M10 10V3', key: 'we2wk2' }],
    ['path', { d: 'M14 10V3', key: 'uvx26u' }],
    ['path', { d: 'M19 13a7 7 0 1 0-7 7', key: 'hrq2v4' }],
    ['path', { d: 'M5 20h14', key: '1dxev2' }],
  ],
  'germ-off': [
    ['path', { d: 'm11 2 .925 1.848', key: 'geewpq' }],
    ['path', { d: 'M13 15h.01', key: 'igtdqu' }],
    ['path', { d: 'M13.424 7.768a2 2 0 1 1 2.808 2.808', key: 'hp87so' }],
    ['path', { d: 'm16 21-1-2.472', key: '197l0j' }],
    ['path', { d: 'M16.988 16.988A12 12 0 0 1 9 20a5 5 0 0 1-2.759-9.171 8.8 8.8 0 0 0 2.307-2.28', key: '8yu960' }],
    ['path', { d: 'm19 2-1 1.804', key: 'qavonm' }],
    ['path', { d: 'm2 19 2.746-1.373', key: '1mv7mx' }],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
    ['path', { d: 'm22 16-2.474-2.13a12 12 0 0 0 1.376-3.786 6 6 0 0 0-10.313-5.151', key: 'o171s' }],
    ['path', { d: 'm22 5-1.804 1', key: '8v36m5' }],
    ['path', { d: 'm3 10 2 2', key: '1n5c32' }],
    ['path', { d: 'M9 16h.01', key: '1zau5q' }],
    ['path', { d: 'M9 20v2', key: 'i2bqo8' }],
  ],
  germ: [
    ['path', { d: 'm11 2 .925 1.848', key: 'geewpq' }],
    ['path', { d: 'M13 15h.01', key: 'igtdqu' }],
    ['path', { d: 'm16 21-1-2.472', key: '197l0j' }],
    ['path', { d: 'm19 2-1 1.804', key: 'qavonm' }],
    ['path', { d: 'm2 19 2.746-1.373', key: '1mv7mx' }],
    ['path', { d: 'm22 16-2.474-2.13', key: '1hzzot' }],
    ['path', { d: 'm22 5-1.804 1', key: '8v36m5' }],
    ['path', { d: 'm3 10 2 2', key: '1n5c32' }],
    ['path', { d: 'M9 16h.01', key: '1zau5q' }],
    ['path', { d: 'M9 20v2', key: 'i2bqo8' }],
    [
      'path',
      {
        d: 'M9.33 7.035c-.51 1.478-1.786 2.93-3.09 3.794A5 5 0 0 0 9 20a12.1 12.1 0 0 0 11.902-9.916A6 6 0 0 0 9.33 7.035',
        key: '1v9lnx',
      },
    ],
    ['circle', { cx: '15', cy: '9', r: '2', key: '14ricq' }],
  ],
  ghost: [
    ['path', { d: 'M15 10v1', key: 'oj8wfp' }],
    [
      'path',
      {
        d: 'M7.528 20.472a1.6 1.6 0 0 1 2.277 0l1.057 1.056a1.6 1.6 0 0 0 2.276 0l1.057-1.056a1.6 1.6 0 0 1 2.277 0l1.114 1.114a1.4 1.4 0 0 0 2.414-1V10a8 8 0 0 0-16 0v10.586a1.4 1.4 0 0 0 2.414 1z',
        key: '1k1cca',
      },
    ],
    ['path', { d: 'M9 10v1', key: '1e14fa' }],
  ],
  gift: [
    ['path', { d: 'M12 7v14', key: '1akyts' }],
    ['path', { d: 'M20 11v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8', key: '1sqzm4' }],
    ['path', { d: 'M7.5 7a1 1 0 0 1 0-5A4.8 8 0 0 1 12 7a4.8 8 0 0 1 4.5-5 1 1 0 0 1 0 5', key: 'kc0143' }],
    ['rect', { x: '3', y: '7', width: '18', height: '4', rx: '1', key: '1hberx' }],
  ],
  'git-branch-minus': [
    ['path', { d: 'M15 6a9 9 0 0 0-9 9V3', key: '1cii5b' }],
    ['path', { d: 'M21 18h-6', key: '139f0c' }],
    ['circle', { cx: '18', cy: '6', r: '3', key: '1h7g24' }],
    ['circle', { cx: '6', cy: '18', r: '3', key: 'fqmcym' }],
  ],
  'git-branch-plus': [
    ['path', { d: 'M6 3v12', key: 'qpgusn' }],
    ['path', { d: 'M18 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6', key: '19f5l6' }],
    ['path', { d: 'M6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6', key: '4qo4z3' }],
    ['path', { d: 'M15 6a9 9 0 0 0-9 9', key: 'or332x' }],
    ['path', { d: 'M18 15v6', key: '9wciyi' }],
    ['path', { d: 'M21 18h-6', key: '139f0c' }],
  ],
  'git-branch': [
    ['path', { d: 'M15 6a9 9 0 0 0-9 9V3', key: '1cii5b' }],
    ['circle', { cx: '18', cy: '6', r: '3', key: '1h7g24' }],
    ['circle', { cx: '6', cy: '18', r: '3', key: 'fqmcym' }],
  ],
  'git-commit-horizontal': [
    ['circle', { cx: '12', cy: '12', r: '3', key: '1v7zrd' }],
    ['line', { x1: '3', x2: '9', y1: '12', y2: '12', key: '1dyftd' }],
    ['line', { x1: '15', x2: '21', y1: '12', y2: '12', key: 'oup4p8' }],
  ],
  'git-commit-vertical': [
    ['path', { d: 'M12 3v6', key: '1holv5' }],
    ['circle', { cx: '12', cy: '12', r: '3', key: '1v7zrd' }],
    ['path', { d: 'M12 15v6', key: 'a9ows0' }],
  ],
  'git-compare-arrows': [
    ['circle', { cx: '5', cy: '6', r: '3', key: '1qnov2' }],
    ['path', { d: 'M12 6h5a2 2 0 0 1 2 2v7', key: '1yj91y' }],
    ['path', { d: 'm15 9-3-3 3-3', key: '1lwv8l' }],
    ['circle', { cx: '19', cy: '18', r: '3', key: '1qljk2' }],
    ['path', { d: 'M12 18H7a2 2 0 0 1-2-2V9', key: '16sdep' }],
    ['path', { d: 'm9 15 3 3-3 3', key: '1m3kbl' }],
  ],
  'git-compare': [
    ['circle', { cx: '18', cy: '18', r: '3', key: '1xkwt0' }],
    ['circle', { cx: '6', cy: '6', r: '3', key: '1lh9wr' }],
    ['path', { d: 'M13 6h3a2 2 0 0 1 2 2v7', key: '1yeb86' }],
    ['path', { d: 'M11 18H8a2 2 0 0 1-2-2V9', key: '19pyzm' }],
  ],
  'git-fork': [
    ['circle', { cx: '12', cy: '18', r: '3', key: '1mpf1b' }],
    ['circle', { cx: '6', cy: '6', r: '3', key: '1lh9wr' }],
    ['circle', { cx: '18', cy: '6', r: '3', key: '1h7g24' }],
    ['path', { d: 'M18 9v2c0 .6-.4 1-1 1H7c-.6 0-1-.4-1-1V9', key: '1uq4wg' }],
    ['path', { d: 'M12 12v3', key: '158kv8' }],
  ],
  'git-graph': [
    ['circle', { cx: '5', cy: '6', r: '3', key: '1qnov2' }],
    ['path', { d: 'M5 9v6', key: '158jrl' }],
    ['circle', { cx: '5', cy: '18', r: '3', key: '104gr9' }],
    ['path', { d: 'M12 3v18', key: '108xh3' }],
    ['circle', { cx: '19', cy: '6', r: '3', key: '108a5v' }],
    ['path', { d: 'M16 15.7A9 9 0 0 0 19 9', key: '1e3vqb' }],
  ],
  'git-merge-conflict': [
    ['path', { d: 'M12 6h4a2 2 0 0 1 2 2v7', key: '18ej7s' }],
    ['path', { d: 'M6 12v9', key: '9e33v1' }],
    ['path', { d: 'm8.5 3.5-5 5', key: 'cpmru9' }],
    ['path', { d: 'm8.5 8.5-5-5', key: '1blc57' }],
    ['circle', { cx: '18', cy: '18', r: '3', key: '1xkwt0' }],
  ],
  'git-merge': [
    ['circle', { cx: '18', cy: '18', r: '3', key: '1xkwt0' }],
    ['circle', { cx: '6', cy: '6', r: '3', key: '1lh9wr' }],
    ['path', { d: 'M6 21V9a9 9 0 0 0 9 9', key: '7kw0sc' }],
  ],
  'git-pull-request-arrow': [
    ['circle', { cx: '5', cy: '6', r: '3', key: '1qnov2' }],
    ['path', { d: 'M5 9v12', key: 'ih889a' }],
    ['circle', { cx: '19', cy: '18', r: '3', key: '1qljk2' }],
    ['path', { d: 'm15 9-3-3 3-3', key: '1lwv8l' }],
    ['path', { d: 'M12 6h5a2 2 0 0 1 2 2v7', key: '1yj91y' }],
  ],
  'git-pull-request-closed': [
    ['path', { d: 'm15.5 3.5 5 5', key: '1kmx7t' }],
    ['path', { d: 'm15.5 8.5 5-5', key: 'saftza' }],
    ['path', { d: 'M18 11.62V15', key: '1greaj' }],
    ['path', { d: 'M6 9v12', key: '1sc30k' }],
    ['circle', { cx: '18', cy: '18', r: '3', key: '1xkwt0' }],
    ['circle', { cx: '6', cy: '6', r: '3', key: '1lh9wr' }],
  ],
  'git-pull-request-create-arrow': [
    ['circle', { cx: '5', cy: '6', r: '3', key: '1qnov2' }],
    ['path', { d: 'M5 9v12', key: 'ih889a' }],
    ['path', { d: 'm15 9-3-3 3-3', key: '1lwv8l' }],
    ['path', { d: 'M12 6h5a2 2 0 0 1 2 2v3', key: '1rbwk6' }],
    ['path', { d: 'M19 15v6', key: '10aioa' }],
    ['path', { d: 'M22 18h-6', key: '1d5gi5' }],
  ],
  'git-pull-request-create': [
    ['circle', { cx: '6', cy: '6', r: '3', key: '1lh9wr' }],
    ['path', { d: 'M6 9v12', key: '1sc30k' }],
    ['path', { d: 'M13 6h3a2 2 0 0 1 2 2v3', key: '1jb6z3' }],
    ['path', { d: 'M18 15v6', key: '9wciyi' }],
    ['path', { d: 'M21 18h-6', key: '139f0c' }],
  ],
  'git-pull-request-draft': [
    ['circle', { cx: '18', cy: '18', r: '3', key: '1xkwt0' }],
    ['circle', { cx: '6', cy: '6', r: '3', key: '1lh9wr' }],
    ['path', { d: 'M18 6V5', key: '1oao2s' }],
    ['path', { d: 'M18 11v-1', key: '11c8tz' }],
    ['line', { x1: '6', x2: '6', y1: '9', y2: '21', key: 'rroup' }],
  ],
  'git-pull-request': [
    ['circle', { cx: '18', cy: '18', r: '3', key: '1xkwt0' }],
    ['circle', { cx: '6', cy: '6', r: '3', key: '1lh9wr' }],
    ['path', { d: 'M13 6h3a2 2 0 0 1 2 2v7', key: '1yeb86' }],
    ['line', { x1: '6', x2: '6', y1: '9', y2: '21', key: 'rroup' }],
  ],
  'glass-water': [
    [
      'path',
      {
        d: 'M5.116 4.104A1 1 0 0 1 6.11 3h11.78a1 1 0 0 1 .994 1.105L17.19 20.21A2 2 0 0 1 15.2 22H8.8a2 2 0 0 1-2-1.79z',
        key: 'p55z4y',
      },
    ],
    ['path', { d: 'M6 12a5 5 0 0 1 6 0 5 5 0 0 0 6 0', key: 'mjntcy' }],
  ],
  glasses: [
    ['circle', { cx: '6', cy: '15', r: '4', key: 'vux9w4' }],
    ['circle', { cx: '18', cy: '15', r: '4', key: '18o8ve' }],
    ['path', { d: 'M14 15a2 2 0 0 0-2-2 2 2 0 0 0-2 2', key: '1ag4bs' }],
    ['path', { d: 'M2.5 13 5 7c.7-1.3 1.4-2 3-2', key: '1hm1gs' }],
    ['path', { d: 'M21.5 13 19 7c-.7-1.3-1.5-2-3-2', key: '1r31ai' }],
  ],
  'globe-ban': [
    ['path', { d: 'M12 22a14.48 14.48 0 0 1-4.008-10C7.993 9.136 9 5.258 11 2.05A10 10 0 0 0 12 22', key: '1nv4me' }],
    ['path', { d: 'm15.172 3.172 5.656 5.656', key: 'dc3sps' }],
    ['path', { d: 'M15.86 14a14.5 14.5 0 0 1-3.859 8 10 10 0 0 0 9.949-9', key: '1wsh3x' }],
    ['path', { d: 'M2 12h10.5', key: '1ymp9b' }],
    ['circle', { cx: '18', cy: '6', r: '4', key: '14r987' }],
  ],
  'globe-check': [
    ['path', { d: 'm15 6 2 2 4-4', key: 'levio8' }],
    ['path', { d: 'M2 12h20A10 10 0 1 1 12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 4-10', key: '46evmv' }],
  ],
  'globe-clock': [
    ['path', { d: 'M15.5 15.758A14.5 14.5 0 0 1 12.001 22 10 10 0 0 1 9.5 2.316', key: 'knf53j' }],
    ['path', { d: 'M17 5.5v1.7l1 .625', key: '1cjmkb' }],
    ['path', { d: 'M2 12h7.5', key: '11xy1t' }],
    ['path', { d: 'M21.678 14.5a10 10 0 0 1-9.677 7.5 14.48 14.48 0 0 1-4.009-10 16 16 0 0 1 .307-3', key: '1spyeb' }],
    ['circle', { cx: '17', cy: '7', r: '5', key: '1fomce' }],
  ],
  'globe-code': [
    ['path', { d: 'M15.5 10 13 7.5 15.5 5', key: '1sohav' }],
    ['path', { d: 'M15.861 14A14.5 14.5 0 0 1 12 22a14.48 14.48 0 0 1 0-20 10 10 0 1 0 9.888 11.5', key: 'd76mpq' }],
    ['path', { d: 'M19.5 5 22 7.5 19.5 10', key: 'hhg2en' }],
    ['path', { d: 'M2 12h8.5', key: 'ovaggd' }],
  ],
  'globe-lock': [
    ['path', { d: 'M15.686 15A14.5 14.5 0 0 1 12 22a14.5 14.5 0 0 1 0-20 10 10 0 1 0 9.542 13', key: 'qkt0x6' }],
    ['path', { d: 'M2 12h8.5', key: 'ovaggd' }],
    ['path', { d: 'M20 6V4a2 2 0 1 0-4 0v2', key: '1of5e8' }],
    ['rect', { width: '8', height: '5', x: '14', y: '6', rx: '1', key: '1fmf51' }],
  ],
  'globe-off': [
    ['path', { d: 'M10.114 4.462A14.5 14.5 0 0 1 12 2a10 10 0 0 1 9.313 13.643', key: '1jq2r7' }],
    ['path', { d: 'M15.557 15.556A14.5 14.5 0 0 1 12 22 10 10 0 0 1 4.929 4.929', key: '1ohfya' }],
    ['path', { d: 'M15.892 10.234A14.5 14.5 0 0 0 12 2a10 10 0 0 0-3.643.687', key: '1fyh9w' }],
    ['path', { d: 'M17.656 12H22', key: '1ttse4' }],
    ['path', { d: 'M19.071 19.071A10 10 0 0 1 12 22 14.5 14.5 0 0 1 8.44 8.45', key: 'rmtjzo' }],
    ['path', { d: 'M2 12h10', key: '19562f' }],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
  ],
  'globe-plus': [
    ['path', { d: 'M15.929 10.563A14.5 14.5 0 0 1 12 22a1 1 0 0 1 0-20 15 15 0 0 1 .68.768', key: 'urjzwq' }],
    ['path', { d: 'M19 2v6', key: '4bpg5p' }],
    ['path', { d: 'M21.92 10.734A10 10 0 0 1 12 22a14.5 14.5 0 0 1 0-20 10 10 0 0 1 1.266.08', key: '1ys78a' }],
    ['path', { d: 'M22 12H2', key: 'v4uh5a' }],
    ['path', { d: 'M22 5h-6', key: 'jo9hv5' }],
  ],
  'globe-x': [
    ['path', { d: 'm16 3 5 5', key: '1husv6' }],
    ['path', { d: 'M2 12h20A10 10 0 1 1 12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 4-10', key: '46evmv' }],
    ['path', { d: 'm21 3-5 5', key: '1g5oa7' }],
  ],
  globe: [
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
    ['path', { d: 'M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20', key: '13o1zl' }],
    ['path', { d: 'M2 12h20', key: '9i4pu4' }],
  ],
  goal: [
    ['path', { d: 'M12 13V2l8 4-8 4', key: '5wlwwj' }],
    ['path', { d: 'M20.561 10.222a9 9 0 1 1-12.55-5.29', key: '1c0wjv' }],
    ['path', { d: 'M8.002 9.997a5 5 0 1 0 8.9 2.02', key: 'gb1g7m' }],
  ],
  'golf-ball': [
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
    ['path', { d: 'M10 16h.01', key: '1bzywj' }],
    ['path', { d: 'M13 13h.01', key: 'rlo28' }],
    ['path', { d: 'M14 17h.01', key: 'otw2dv' }],
    ['path', { d: 'M16 10h.01', key: '1m94wz' }],
    ['path', { d: 'M17 14h.01', key: '7oqj8z' }],
  ],
  gpu: [
    ['path', { d: 'M2 17h18a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2H2', key: 'hpo31w' }],
    ['path', { d: 'M2 21V3', key: '1bzk4w' }],
    ['path', { d: 'M7 17v3a1 1 0 0 0 1 1h5a1 1 0 0 0 1-1v-3', key: '5hbqbf' }],
    ['circle', { cx: '16', cy: '11', r: '2', key: 'qt15rb' }],
    ['circle', { cx: '8', cy: '11', r: '2', key: 'ssideg' }],
  ],
  'graduation-cap': [
    [
      'path',
      {
        d: 'M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z',
        key: 'j76jl0',
      },
    ],
    ['path', { d: 'M22 10v6', key: '1lu8f3' }],
    ['path', { d: 'M6 12.5V16a6 3 0 0 0 12 0v-3.5', key: '1r8lef' }],
  ],
  grape: [
    ['path', { d: 'M22 5V2l-5.89 5.89', key: '1eenpo' }],
    ['circle', { cx: '16.6', cy: '15.89', r: '3', key: 'xjtalx' }],
    ['circle', { cx: '8.11', cy: '7.4', r: '3', key: 'u2fv6i' }],
    ['circle', { cx: '12.35', cy: '11.65', r: '3', key: 'i6i8g7' }],
    ['circle', { cx: '13.91', cy: '5.85', r: '3', key: '6ye0dv' }],
    ['circle', { cx: '18.15', cy: '10.09', r: '3', key: 'snx9no' }],
    ['circle', { cx: '6.56', cy: '13.2', r: '3', key: '17x4xg' }],
    ['circle', { cx: '10.8', cy: '17.44', r: '3', key: '1hogw9' }],
    ['circle', { cx: '5', cy: '19', r: '3', key: '1sn6vo' }],
  ],
  'graph-hub': [
    ['circle', { cx: '12', cy: '7', r: '4', key: '17ys0d' }],
    ['circle', { cx: '4', cy: '19', r: '2', key: 'p3m9r0' }],
    ['circle', { cx: '12', cy: '19', r: '2', key: '13j0tp' }],
    ['circle', { cx: '20', cy: '19', r: '2', key: '1obnsp' }],
    ['path', { d: 'M8 7a4 4 0 0 0-4 4v6', key: '4fno04' }],
    ['path', { d: 'M12 11v6', key: '1bwqyc' }],
    ['path', { d: 'M16 7a4 4 0 0 1 4 4v6', key: '1sfi0q' }],
  ],
  'graph-path': [
    ['path', { d: 'm10.628 11.163 3.744 2.674', key: 'r97km5' }],
    ['path', { d: 'm16.895 13.21 2.21-4.42', key: 'nhb4wb' }],
    ['path', { d: 'm5.163 15.372 2.674-3.744', key: '1yrm1r' }],
    ['circle', { cx: '16', cy: '15', r: '2', key: '14c3ya' }],
    ['circle', { cx: '20', cy: '7', r: '2', key: '9w7p1x' }],
    ['circle', { cx: '4', cy: '17', r: '2', key: '9p4efm' }],
    ['circle', { cx: '9', cy: '10', r: '2', key: '1rg6o2' }],
  ],
  'graph-ring': [
    ['path', { d: 'M17.006 19.241a8 8 0 0 1-10.011 0', key: '1nx084' }],
    ['path', { d: 'M19.919 14.143a8 8 0 0 0-4.971-8.583', key: 'b4cxsx' }],
    ['path', { d: 'M4.081 14.143A8 8 0 0 1 9.052 5.56', key: '3pq2gx' }],
    ['circle', { cx: '12', cy: '5.001', r: '3', key: '1ac2no' }],
    ['circle', { cx: '19', cy: '17', r: '3', key: '1otbdv' }],
    ['circle', { cx: '5', cy: '17', r: '3', key: '1d8p0c' }],
  ],
  'graph-star': [
    ['path', { d: 'm12.342 9.316 1.764-3.527', key: 'mh60h2' }],
    ['path', { d: 'm12.59 14.545 2.35 3.759', key: '4imxmd' }],
    ['path', { d: 'm13.982 12.332 4.03.447', key: '1ivffm' }],
    ['path', { d: 'M5.414 17.586 8.88 14.12', key: '6yuyfk' }],
    ['path', { d: 'M9.025 9.742 5.317 5.505', key: '2rwptg' }],
    ['circle', { cx: '11', cy: '12', r: '3', key: 'j2555u' }],
    ['circle', { cx: '15', cy: '4', r: '2', key: '4awe34' }],
    ['circle', { cx: '16', cy: '20', r: '2', key: '1vifvg' }],
    ['circle', { cx: '20', cy: '13', r: '2', key: '1ofwxo' }],
    ['circle', { cx: '4', cy: '19', r: '2', key: 'p3m9r0' }],
    ['circle', { cx: '4', cy: '4', r: '2', key: 'bt5ra8' }],
  ],
  'grid-2x2-check': [
    [
      'path',
      { d: 'M12 3v17a1 1 0 0 1-1 1H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v6a1 1 0 0 1-1 1H3', key: '11za1p' },
    ],
    ['path', { d: 'm16 19 2 2 4-4', key: '1b14m6' }],
  ],
  'grid-2x2-plus': [
    [
      'path',
      { d: 'M12 3v17a1 1 0 0 1-1 1H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v6a1 1 0 0 1-1 1H3', key: '11za1p' },
    ],
    ['path', { d: 'M16 19h6', key: 'xwg31i' }],
    ['path', { d: 'M19 22v-6', key: 'qhmiwi' }],
  ],
  'grid-2x2-x': [
    [
      'path',
      { d: 'M12 3v17a1 1 0 0 1-1 1H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v6a1 1 0 0 1-1 1H3', key: '11za1p' },
    ],
    ['path', { d: 'm16.5 16.5 5 5', key: 'zc9lw7' }],
    ['path', { d: 'm16.5 21.5 5-5', key: '1fr29m' }],
  ],
  'grid-2x2': [
    ['path', { d: 'M12 3v18', key: '108xh3' }],
    ['path', { d: 'M3 12h18', key: '1i2n21' }],
    ['rect', { x: '3', y: '3', width: '18', height: '18', rx: '2', key: 'h1oib' }],
  ],
  'grid-3x2': [
    ['path', { d: 'M15 3v18', key: '14nvp0' }],
    ['path', { d: 'M3 12h18', key: '1i2n21' }],
    ['path', { d: 'M9 3v18', key: 'fh3hqa' }],
    ['rect', { x: '3', y: '3', width: '18', height: '18', rx: '2', key: 'h1oib' }],
  ],
  'grid-3x3-off': [
    ['path', { d: 'M15 9.344V3', key: '1h7hba' }],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
    ['path', { d: 'M20.414 20.414A2 2 0 0 1 19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 .586-1.414', key: '1fiavw' }],
    ['path', { d: 'M20.656 15H21', key: 'x1477l' }],
    ['path', { d: 'M21 9h-6.344', key: 'kb2byb' }],
    ['path', { d: 'M3 15h12v6', key: 'w2r60b' }],
    ['path', { d: 'M3 9h6v12', key: 'xtmh3q' }],
    ['path', { d: 'M8.656 3H19a2 2 0 0 1 2 2v10.343', key: 'n2a0u2' }],
    ['path', { d: 'M9 3v.344', key: 'v8jdfa' }],
  ],
  'grid-3x3': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['path', { d: 'M3 9h18', key: '1pudct' }],
    ['path', { d: 'M3 15h18', key: '5xshup' }],
    ['path', { d: 'M9 3v18', key: 'fh3hqa' }],
    ['path', { d: 'M15 3v18', key: '14nvp0' }],
  ],
  'grid-lines-horizontal': [
    ['path', { d: 'M3 9h18', key: '1pudct' }],
    ['path', { d: 'M3 15h18', key: '5xshup' }],
  ],
  'grid-lines-vertical': [
    ['path', { d: 'M9 3v18', key: 'fh3hqa' }],
    ['path', { d: 'M15 3v18', key: '14nvp0' }],
  ],
  'grid-lines': [
    ['path', { d: 'M3 9h18', key: '1pudct' }],
    ['path', { d: 'M3 15h18', key: '5xshup' }],
    ['path', { d: 'M9 3v18', key: 'fh3hqa' }],
    ['path', { d: 'M15 3v18', key: '14nvp0' }],
  ],
  'grip-horizontal': [
    ['circle', { cx: '12', cy: '9', r: '1', key: '124mty' }],
    ['circle', { cx: '19', cy: '9', r: '1', key: '1ruzo2' }],
    ['circle', { cx: '5', cy: '9', r: '1', key: '1a8b28' }],
    ['circle', { cx: '12', cy: '15', r: '1', key: '1e56xg' }],
    ['circle', { cx: '19', cy: '15', r: '1', key: '1a92ep' }],
    ['circle', { cx: '5', cy: '15', r: '1', key: '5r1jwy' }],
  ],
  'grip-vertical': [
    ['circle', { cx: '9', cy: '12', r: '1', key: '1vctgf' }],
    ['circle', { cx: '9', cy: '5', r: '1', key: 'hp0tcf' }],
    ['circle', { cx: '9', cy: '19', r: '1', key: 'fkjjf6' }],
    ['circle', { cx: '15', cy: '12', r: '1', key: '1tmaij' }],
    ['circle', { cx: '15', cy: '5', r: '1', key: '19l28e' }],
    ['circle', { cx: '15', cy: '19', r: '1', key: 'f4zoj3' }],
  ],
  grip: [
    ['circle', { cx: '12', cy: '5', r: '1', key: 'gxeob9' }],
    ['circle', { cx: '19', cy: '5', r: '1', key: 'w8mnmm' }],
    ['circle', { cx: '5', cy: '5', r: '1', key: 'lttvr7' }],
    ['circle', { cx: '12', cy: '12', r: '1', key: '41hilf' }],
    ['circle', { cx: '19', cy: '12', r: '1', key: '1wjl8i' }],
    ['circle', { cx: '5', cy: '12', r: '1', key: '1pcz8c' }],
    ['circle', { cx: '12', cy: '19', r: '1', key: 'lyex9k' }],
    ['circle', { cx: '19', cy: '19', r: '1', key: 'shf9b7' }],
    ['circle', { cx: '5', cy: '19', r: '1', key: 'bfqh0e' }],
  ],
  groceries: [
    ['path', { d: 'M10 15h4', key: '192ueg' }],
    [
      'path',
      {
        d: 'M19.424 11.095a2.5 2.5 0 0 0 .471-2.309 2 2 0 0 0 .424-3.286 2 2 0 0 0-2.143-3.322 2 2 0 0 0-.676.502 2 2 0 0 0-3.287.424 2.5 2.5 0 0 0-3.189 2.06A3 3 0 0 0 12 11l4-4',
        key: 'qynk4m',
      },
    ],
    ['path', { d: 'M4 12.006A1 1 0 0 1 4.994 11H19a1 1 0 0 1 1 1v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z', key: '1vaooh' }],
    ['path', { d: 'M7 11a4 4 0 0 1-4-4V5a1 1 0 0 1 1-1h2a4 4 0 0 1 3.584 2.222', key: 'g8d7pq' }],
  ],
  group: [
    ['path', { d: 'M3 7V5c0-1.1.9-2 2-2h2', key: 'adw53z' }],
    ['path', { d: 'M17 3h2c1.1 0 2 .9 2 2v2', key: 'an4l38' }],
    ['path', { d: 'M21 17v2c0 1.1-.9 2-2 2h-2', key: '144t0e' }],
    ['path', { d: 'M7 21H5c-1.1 0-2-.9-2-2v-2', key: 'rtnfgi' }],
    ['rect', { width: '7', height: '5', x: '7', y: '7', rx: '1', key: '1eyiv7' }],
    ['rect', { width: '7', height: '5', x: '10', y: '12', rx: '1', key: '1qlmkx' }],
  ],
  'guitar-electric': [
    ['path', { d: 'm12.172 11.828 4.242-4.242', key: '2r10qn' }],
    [
      'path',
      {
        d: 'M16.414 7.586A2 2 0 0 0 17 6.172V5a2 2 0 0 1 1.177-1.823L20.59 2.09a1 1 0 0 1 1.32 1.32l-1.088 2.412A2 2 0 0 1 19 7h-1a2 2 0 0 0-1.586.586',
        key: '1b3dk0',
      },
    ],
    ['path', { d: 'm6 16 2 2', key: '16qmzd' }],
    [
      'path',
      {
        d: 'M8.23 9.85a3 3 0 0 1 1.28-1.454 1 1 0 0 1 1.496.815 4 4 0 0 0 3.783 3.783 1 1 0 0 1 .815 1.496 3 3 0 0 1-1.454 1.28l-.92.38A2 2 0 0 0 12 18a4 4 0 0 1-4 4 6 6 0 0 1-6-6 4 4 0 0 1 4-4 2 2 0 0 0 1.85-1.23z',
        key: '12fx6v',
      },
    ],
  ],
  guitar: [
    ['path', { d: 'm11.9 12.1 4.514-4.514', key: '109xqo' }],
    [
      'path',
      {
        d: 'M20.1 2.3a1 1 0 0 0-1.4 0l-1.114 1.114A2 2 0 0 0 17 4.828v1.344a2 2 0 0 1-.586 1.414A2 2 0 0 1 17.828 7h1.344a2 2 0 0 0 1.414-.586L21.7 5.3a1 1 0 0 0 0-1.4z',
        key: 'txyc8t',
      },
    ],
    ['path', { d: 'm6 16 2 2', key: '16qmzd' }],
    [
      'path',
      {
        d: 'M8.23 9.85A3 3 0 0 1 11 8a5 5 0 0 1 5 5 3 3 0 0 1-1.85 2.77l-.92.38A2 2 0 0 0 12 18a4 4 0 0 1-4 4 6 6 0 0 1-6-6 4 4 0 0 1 4-4 2 2 0 0 0 1.85-1.23z',
        key: '1de1vg',
      },
    ],
  ],
  'half-note': [
    ['circle', { cx: '12', cy: '18', r: '4', key: 'm3r9ws' }],
    ['path', { d: 'M16 18V2', key: '40x2m5' }],
  ],
  ham: [
    ['path', { d: 'M13.144 21.144A7.274 10.445 45 1 0 2.856 10.856', key: '1k1t7q' }],
    ['path', { d: 'M13.144 21.144A7.274 4.365 45 0 0 2.856 10.856a7.274 4.365 45 0 0 10.288 10.288', key: '153t1g' }],
    [
      'path',
      { d: 'M16.565 10.435 18.6 8.4a2.501 2.501 0 1 0 1.65-4.65 2.5 2.5 0 1 0-4.66 1.66l-2.024 2.025', key: 'gzrt0n' },
    ],
    ['path', { d: 'm8.5 16.5-1-1', key: 'otr954' }],
  ],
  hamburger: [
    ['path', { d: 'M12 16H4a2 2 0 1 1 0-4h16a2 2 0 1 1 0 4h-4.25', key: '5dloqd' }],
    ['path', { d: 'M5 12a2 2 0 0 1-2-2 9 7 0 0 1 18 0 2 2 0 0 1-2 2', key: '1vl3my' }],
    ['path', { d: 'M5 16a2 2 0 0 0-2 2 3 3 0 0 0 3 3h12a3 3 0 0 0 3-3 2 2 0 0 0-2-2', key: 'bh8yni' }],
    ['path', { d: 'm6.67 12 6.13 4.6a2 2 0 0 0 2.8-.4l3.15-4.2', key: 'qqzweh' }],
  ],
  hammer: [
    ['path', { d: 'm15 12-9.373 9.373a1 1 0 0 1-3.001-3L12 9', key: '1hayfq' }],
    ['path', { d: 'm18 15 4-4', key: '16gjal' }],
    [
      'path',
      {
        d: 'm21.5 11.5-1.914-1.914A2 2 0 0 1 19 8.172v-.344a2 2 0 0 0-.586-1.414l-1.657-1.657A6 6 0 0 0 12.516 3H9l1.243 1.243A6 6 0 0 1 12 8.485V10l2 2h1.172a2 2 0 0 1 1.414.586L18.5 14.5',
        key: '15ts47',
      },
    ],
  ],
  'hand-coins': [
    ['path', { d: 'M11 15h2a2 2 0 1 0 0-4h-3c-.6 0-1.1.2-1.4.6L3 17', key: 'geh8rc' }],
    [
      'path',
      {
        d: 'm7 21 1.6-1.4c.3-.4.8-.6 1.4-.6h4c1.1 0 2.1-.4 2.8-1.2l4.6-4.4a2 2 0 0 0-2.75-2.91l-4.2 3.9',
        key: '1fto5m',
      },
    ],
    ['path', { d: 'm2 16 6 6', key: '1pfhp9' }],
    ['circle', { cx: '16', cy: '9', r: '2.9', key: '1n0dlu' }],
    ['circle', { cx: '6', cy: '5', r: '3', key: '151irh' }],
  ],
  'hand-fist': [
    [
      'path',
      {
        d: 'M12.035 17.012a3 3 0 0 0-3-3l-.311-.002a.72.72 0 0 1-.505-1.229l1.195-1.195A2 2 0 0 1 10.828 11H12a2 2 0 0 0 0-4H9.243a3 3 0 0 0-2.122.879l-2.707 2.707A4.83 4.83 0 0 0 3 14a8 8 0 0 0 8 8h2a8 8 0 0 0 8-8V7a2 2 0 1 0-4 0v2a2 2 0 1 0 4 0',
        key: '1ff7rl',
      },
    ],
    ['path', { d: 'M13.888 9.662A2 2 0 0 0 17 8V5a2 2 0 1 0-4 0', key: '16wfwk' }],
    ['path', { d: 'M9 5a2 2 0 1 0-4 0v5', key: 'y5ytgh' }],
    ['path', { d: 'M9 7V4a2 2 0 1 1 4 0v3.268', key: 'kp8s8p' }],
  ],
  'hand-grab': [
    ['path', { d: 'M18 11.5V9a2 2 0 0 0-2-2 2 2 0 0 0-2 2v1.4', key: 'ldqwxn' }],
    ['path', { d: 'M14 10V8a2 2 0 0 0-2-2 2 2 0 0 0-2 2v2', key: 'mxihh1' }],
    ['path', { d: 'M10 9.9V9a2 2 0 0 0-2-2 2 2 0 0 0-2 2v5', key: '1eivvc' }],
    ['path', { d: 'M6 14a2 2 0 0 0-2-2 2 2 0 0 0-2 2', key: 'p08t8o' }],
    ['path', { d: 'M18 11a2 2 0 1 1 4 0v3a8 8 0 0 1-8 8h-4a8 8 0 0 1-8-8 2 2 0 1 1 4 0', key: '1etffm' }],
  ],
  'hand-heart': [
    ['path', { d: 'M11 14h2a2 2 0 0 0 0-4h-3c-.6 0-1.1.2-1.4.6L3 16', key: '1v1a37' }],
    [
      'path',
      {
        d: 'm14.45 13.39 5.05-4.694C20.196 8 21 6.85 21 5.75a2.75 2.75 0 0 0-4.797-1.837.276.276 0 0 1-.406 0A2.75 2.75 0 0 0 11 5.75c0 1.2.802 2.248 1.5 2.946L16 11.95',
        key: 'fhfbnt',
      },
    ],
    ['path', { d: 'm2 15 6 6', key: '10dquu' }],
    [
      'path',
      { d: 'm7 20 1.6-1.4c.3-.4.8-.6 1.4-.6h4c1.1 0 2.1-.4 2.8-1.2l4.6-4.4a1 1 0 0 0-2.75-2.91', key: '1x6kdw' },
    ],
  ],
  'hand-helping': [
    ['path', { d: 'M11 12h2a2 2 0 1 0 0-4h-3c-.6 0-1.1.2-1.4.6L3 14', key: '1j4xps' }],
    [
      'path',
      {
        d: 'm7 18 1.6-1.4c.3-.4.8-.6 1.4-.6h4c1.1 0 2.1-.4 2.8-1.2l4.6-4.4a2 2 0 0 0-2.75-2.91l-4.2 3.9',
        key: 'uospg8',
      },
    ],
    ['path', { d: 'm2 13 6 6', key: '16e5sb' }],
  ],
  'hand-metal': [
    ['path', { d: 'M18 12.5V10a2 2 0 0 0-2-2 2 2 0 0 0-2 2v1.4', key: '16zw0k' }],
    ['path', { d: 'M14 11V9a2 2 0 1 0-4 0v2', key: '94qvcw' }],
    ['path', { d: 'M10 10.5V5a2 2 0 1 0-4 0v9', key: 'm1ah89' }],
    [
      'path',
      {
        d: 'm7 15-1.76-1.76a2 2 0 0 0-2.83 2.82l3.6 3.6C7.5 21.14 9.2 22 12 22h2a8 8 0 0 0 8-8V7a2 2 0 1 0-4 0v5',
        key: 't1skq1',
      },
    ],
  ],
  'hand-platter': [
    ['path', { d: 'M12 3V2', key: 'ar7q03' }],
    [
      'path',
      {
        d: 'm15.4 17.4 3.2-2.8a2 2 0 1 1 2.8 2.9l-3.6 3.3c-.7.8-1.7 1.2-2.8 1.2h-4c-1.1 0-2.1-.4-2.8-1.2l-1.302-1.464A1 1 0 0 0 6.151 19H5',
        key: 'n2g93r',
      },
    ],
    ['path', { d: 'M2 14h12a2 2 0 0 1 0 4h-2', key: '1o2jem' }],
    ['path', { d: 'M4 10h16', key: 'img6z1' }],
    ['path', { d: 'M5 10a7 7 0 0 1 14 0', key: '1ega1o' }],
    ['path', { d: 'M5 14v6a1 1 0 0 1-1 1H2', key: '1hescx' }],
  ],
  'hand-truck': [
    [
      'path',
      {
        d: 'm15.614 7.108-2.115-4.53a1 1 0 0 0-1.329-.484l-2.3 1.073a1 1 0 0 0-.484 1.33l4.783 10.247a1 1 0 0 0 1.329.483l5.925-2.765a1 1 0 0 0 .483-1.329l-2.245-4.81a1 1 0 0 0-1.329-.484l-6.831 3.188',
        key: 'pqzt8h',
      },
    ],
    ['path', { d: 'M2 3.268a2 2 0 0 1 2.812.886l7 15a2 2 0 0 0 2.659.967L20 17.54', key: 'rgeh82' }],
    ['circle', { cx: '10', cy: '20', r: '2', key: '1xzdoj' }],
  ],
  hand: [
    ['path', { d: 'M18 11V6a2 2 0 0 0-2-2 2 2 0 0 0-2 2', key: '9oxfbm' }],
    ['path', { d: 'M14 10V4a2 2 0 0 0-2-2 2 2 0 0 0-2 2v2', key: 'xd57qx' }],
    ['path', { d: 'M10 10.5V6a2 2 0 0 0-2-2 2 2 0 0 0-2 2v8', key: '1ej2ej' }],
    [
      'path',
      {
        d: 'M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15',
        key: '1s1gnw',
      },
    ],
  ],
  handbag: [
    [
      'path',
      {
        d: 'M2.048 18.566A2 2 0 0 0 4 21h16a2 2 0 0 0 1.952-2.434l-2-9A2 2 0 0 0 18 8H6a2 2 0 0 0-1.952 1.566z',
        key: '1qbui5',
      },
    ],
    ['path', { d: 'M8 11V6a4 4 0 0 1 8 0v5', key: 'tcht90' }],
  ],
  'handle-bottom-right': [
    ['path', { d: 'M21 8 8 21', key: '16gpkk' }],
    ['path', { d: 'm21 15-6 6', key: '1kohh4' }],
  ],
  'hands-folded': [
    ['path', { d: 'M12 14V4a2 2 0 0 0-4 0v3c0 1.5-1 3-1 4v1c0 1-.667 1.667-1 2l-3.5 3.5', key: '180hzp' }],
    ['path', { d: 'M12 4a2 2 0 0 1 4 0v3c0 1.5 1 3 1 4v1c0 1 .667 1.667 1 2l3.5 3.5', key: '1y5079' }],
    ['path', { d: 'm17.5 21.5-4.328-4.328A4 4 0 0 1 12 14.343a4 4 0 0 1-1.172 2.829L6.5 21.5', key: 'undcgu' }],
    ['path', { d: 'm2 17 5 5', key: 'k3ixwj' }],
    ['path', { d: 'm22 17-5 5', key: 'gqnmv0' }],
  ],
  handshake: [
    ['path', { d: 'm11 17 2 2a1 1 0 1 0 3-3', key: 'efffak' }],
    [
      'path',
      {
        d: 'm14 14 2.5 2.5a1 1 0 1 0 3-3l-3.88-3.88a3 3 0 0 0-4.24 0l-.88.88a1 1 0 1 1-3-3l2.81-2.81a5.79 5.79 0 0 1 7.06-.87l.47.28a2 2 0 0 0 1.42.25L21 4',
        key: '9pr0kb',
      },
    ],
    ['path', { d: 'm21 3 1 11h-2', key: '1tisrp' }],
    ['path', { d: 'M3 3 2 14l6.5 6.5a1 1 0 1 0 3-3', key: '1uvwmv' }],
    ['path', { d: 'M3 4h8', key: '1ep09j' }],
  ],
  'hard-drive-download': [
    ['path', { d: 'M10 18h.01', key: 'h775k' }],
    ['path', { d: 'M12 2v8', key: '1q4o3n' }],
    ['path', { d: 'm15 7-3 3-3-3', key: 'uh5z7t' }],
    ['path', { d: 'M6 18h.01', key: 'uhywen' }],
    ['rect', { x: '2', y: '14', width: '20', height: '8', rx: '2', key: 'rlpjsu' }],
  ],
  'hard-drive-upload': [
    ['path', { d: 'M10 18h.01', key: 'h775k' }],
    ['path', { d: 'M12 2v8', key: '1q4o3n' }],
    ['rect', { x: '2', y: '14', width: '20', height: '8', rx: '2', key: 'rlpjsu' }],
    ['path', { d: 'M6 18h.01', key: 'uhywen' }],
    ['path', { d: 'm15 5-3-3-3 3', key: 'itvq4r' }],
  ],
  'hard-drive': [
    ['path', { d: 'M10 16h.01', key: '1bzywj' }],
    [
      'path',
      {
        d: 'M2.212 11.577a2 2 0 0 0-.212.896V18a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-5.527a2 2 0 0 0-.212-.896L18.55 5.11A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z',
        key: '18tbho',
      },
    ],
    ['path', { d: 'M21.946 12.013H2.054', key: 'zqlbp7' }],
    ['path', { d: 'M6 16h.01', key: '1pmjb7' }],
  ],
  'hard-hat': [
    ['path', { d: 'M10 10V5a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v5', key: '1p9q5i' }],
    ['path', { d: 'M14 6a6 6 0 0 1 6 6v3', key: '1hnv84' }],
    ['path', { d: 'M4 15v-3a6 6 0 0 1 6-6', key: '9ciidu' }],
    ['rect', { x: '2', y: '15', width: '20', height: '4', rx: '1', key: 'g3x8cw' }],
  ],
  hash: [
    ['line', { x1: '4', x2: '20', y1: '9', y2: '9', key: '4lhtct' }],
    ['line', { x1: '4', x2: '20', y1: '15', y2: '15', key: 'vyu0kd' }],
    ['line', { x1: '10', x2: '8', y1: '3', y2: '21', key: '1ggp8o' }],
    ['line', { x1: '16', x2: '14', y1: '3', y2: '21', key: 'weycgp' }],
  ],
  'hat-glasses': [
    ['path', { d: 'M14 18a2 2 0 0 0-4 0', key: '1v8fkw' }],
    [
      'path',
      {
        d: 'm19 11-2.11-6.657a2 2 0 0 0-2.752-1.148l-1.276.61A2 2 0 0 1 12 4H8.5a2 2 0 0 0-1.925 1.456L5 11',
        key: '1fkr7p',
      },
    ],
    ['path', { d: 'M2 11h20', key: '3eubbj' }],
    ['circle', { cx: '17', cy: '18', r: '3', key: '82mm0e' }],
    ['circle', { cx: '7', cy: '18', r: '3', key: 'lvkj7j' }],
  ],
  haze: [
    ['path', { d: 'm5.2 6.2 1.4 1.4', key: '17imol' }],
    ['path', { d: 'M2 13h2', key: '13gyu8' }],
    ['path', { d: 'M20 13h2', key: '16rner' }],
    ['path', { d: 'm17.4 7.6 1.4-1.4', key: 't4xlah' }],
    ['path', { d: 'M22 17H2', key: '1gtaj3' }],
    ['path', { d: 'M22 21H2', key: '1gy6en' }],
    ['path', { d: 'M16 13a4 4 0 0 0-8 0', key: '1dyczq' }],
    ['path', { d: 'M12 5V2.5', key: '1vytko' }],
  ],
  hd: [
    ['path', { d: 'M10 12H6', key: '15f2ro' }],
    ['path', { d: 'M10 15V9', key: '1lckn7' }],
    [
      'path',
      {
        d: 'M14 14.5a.5.5 0 0 0 .5.5h1a2.5 2.5 0 0 0 2.5-2.5v-1A2.5 2.5 0 0 0 15.5 9h-1a.5.5 0 0 0-.5.5z',
        key: 'b3f847',
      },
    ],
    ['path', { d: 'M6 15V9', key: '12stmj' }],
    ['rect', { x: '2', y: '5', width: '20', height: '14', rx: '2', key: 'qneu4z' }],
  ],
  'hdmi-port': [
    [
      'path',
      {
        d: 'M22 9a1 1 0 0 0-1-1H3a1 1 0 0 0-1 1v4a1 1 0 0 0 1 1h.5a2 2 0 0 1 1.6.8l.3.4A2 2 0 0 0 7 16h10a2 2 0 0 0 1.6-.8l.3-.4a2 2 0 0 1 1.6-.8h.5a1 1 0 0 0 1-1z',
        key: '16jz16',
      },
    ],
    ['path', { d: 'M8 12h8', key: '1wcyev' }],
  ],
  'heading-1': [
    ['path', { d: 'M4 12h8', key: '17cfdx' }],
    ['path', { d: 'M4 18V6', key: '1rz3zl' }],
    ['path', { d: 'M12 18V6', key: 'zqpxq5' }],
    ['path', { d: 'm17 12 3-2v8', key: '1hhhft' }],
  ],
  'heading-2': [
    ['path', { d: 'M4 12h8', key: '17cfdx' }],
    ['path', { d: 'M4 18V6', key: '1rz3zl' }],
    ['path', { d: 'M12 18V6', key: 'zqpxq5' }],
    ['path', { d: 'M21 18h-4c0-4 4-3 4-6 0-1.5-2-2.5-4-1', key: '9jr5yi' }],
  ],
  'heading-3': [
    ['path', { d: 'M4 12h8', key: '17cfdx' }],
    ['path', { d: 'M4 18V6', key: '1rz3zl' }],
    ['path', { d: 'M12 18V6', key: 'zqpxq5' }],
    ['path', { d: 'M17.5 10.5c1.7-1 3.5 0 3.5 1.5a2 2 0 0 1-2 2', key: '68ncm8' }],
    ['path', { d: 'M17 17.5c2 1.5 4 .3 4-1.5a2 2 0 0 0-2-2', key: '1ejuhz' }],
  ],
  'heading-4': [
    ['path', { d: 'M12 18V6', key: 'zqpxq5' }],
    ['path', { d: 'M17 10v3a1 1 0 0 0 1 1h3', key: 'tj5zdr' }],
    ['path', { d: 'M21 10v8', key: '1kdml4' }],
    ['path', { d: 'M4 12h8', key: '17cfdx' }],
    ['path', { d: 'M4 18V6', key: '1rz3zl' }],
  ],
  'heading-5': [
    ['path', { d: 'M4 12h8', key: '17cfdx' }],
    ['path', { d: 'M4 18V6', key: '1rz3zl' }],
    ['path', { d: 'M12 18V6', key: 'zqpxq5' }],
    ['path', { d: 'M17 13v-3h4', key: '1nvgqp' }],
    ['path', { d: 'M17 17.7c.4.2.8.3 1.3.3 1.5 0 2.7-1.1 2.7-2.5S19.8 13 18.3 13H17', key: '2nebdn' }],
  ],
  'heading-6': [
    ['path', { d: 'M4 12h8', key: '17cfdx' }],
    ['path', { d: 'M4 18V6', key: '1rz3zl' }],
    ['path', { d: 'M12 18V6', key: 'zqpxq5' }],
    ['circle', { cx: '19', cy: '16', r: '2', key: '15mx69' }],
    ['path', { d: 'M20 10c-2 2-3 3.5-3 6', key: 'f35dl0' }],
  ],
  'headphone-off': [
    ['path', { d: 'M21 14h-1.343', key: '1jdnxi' }],
    ['path', { d: 'M9.128 3.47A9 9 0 0 1 21 12v3.343', key: '6kipu2' }],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
    ['path', { d: 'M20.414 20.414A2 2 0 0 1 19 21h-1a2 2 0 0 1-2-2v-3', key: '9x50f4' }],
    ['path', { d: 'M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 2.636-6.364', key: '1bkxnm' }],
  ],
  headphones: [
    [
      'path',
      {
        d: 'M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3',
        key: '1xhozi',
      },
    ],
  ],
  headset: [
    [
      'path',
      {
        d: 'M3 11h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zm0 0a9 9 0 1 1 18 0m0 0v5a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2z',
        key: '8xe7lp',
      },
    ],
    ['path', { d: 'M21 16v2a4 4 0 0 1-4 4h-5', key: '1x7m43' }],
  ],
  'heart-crack': [
    [
      'path',
      {
        d: 'M12.409 5.824c-.702.792-1.15 1.496-1.415 2.166l2.153 2.156a.5.5 0 0 1 0 .707l-2.293 2.293a.5.5 0 0 0 0 .707L12 15',
        key: 'idzbju',
      },
    ],
    [
      'path',
      {
        d: 'M13.508 20.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5a5.5 5.5 0 0 1 9.591-3.677.6.6 0 0 0 .818.001A5.5 5.5 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5z',
        key: '1su70f',
      },
    ],
  ],
  'heart-handshake': [
    [
      'path',
      {
        d: 'M19.414 14.414C21 12.828 22 11.5 22 9.5a5.5 5.5 0 0 0-9.591-3.676.6.6 0 0 1-.818.001A5.5 5.5 0 0 0 2 9.5c0 2.3 1.5 4 3 5.5l5.535 5.362a2 2 0 0 0 2.879.052 2.12 2.12 0 0 0-.004-3 2.124 2.124 0 1 0 3-3 2.124 2.124 0 0 0 3.004 0 2 2 0 0 0 0-2.828l-1.881-1.882a2.41 2.41 0 0 0-3.409 0l-1.71 1.71a2 2 0 0 1-2.828 0 2 2 0 0 1 0-2.828l2.823-2.762',
        key: '17lmqv',
      },
    ],
  ],
  'heart-minus': [
    [
      'path',
      {
        d: 'm14.876 18.99-1.368 1.323a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5a5.2 5.2 0 0 1-.244 1.572',
        key: '15yztm',
      },
    ],
    ['path', { d: 'M15 15h6', key: '1u4692' }],
  ],
  'heart-off': [
    [
      'path',
      {
        d: 'M10.5 4.893a5.5 5.5 0 0 1 1.091.931.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 1.872-1.002 3.356-2.187 4.655',
        key: '1inpfl',
      },
    ],
    [
      'path',
      {
        d: 'm16.967 16.967-3.459 3.346a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5a5.5 5.5 0 0 1 2.747-4.761',
        key: 'vbc6x7',
      },
    ],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
  ],
  'heart-plus': [
    [
      'path',
      {
        d: 'm14.479 19.374-.971.939a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5a5.2 5.2 0 0 1-.219 1.49',
        key: 'wg5jx',
      },
    ],
    ['path', { d: 'M15 15h6', key: '1u4692' }],
    ['path', { d: 'M18 12v6', key: '1houu1' }],
  ],
  'heart-pulse': [
    [
      'path',
      {
        d: 'M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5',
        key: 'mvr1a0',
      },
    ],
    ['path', { d: 'M3.22 13H9.5l.5-1 2 4.5 2-7 1.5 3.5h5.27', key: 'auskq0' }],
  ],
  'heart-x': [
    ['path', { d: 'm15.5 12.5 5 5', key: '15wbfr' }],
    ['path', { d: 'm20.5 12.5-5 5', key: 'o012pn' }],
    [
      'path',
      {
        d: 'M21.955 8.774a5.5 5.5 0 0 0-9.546-2.95.6.6 0 0 1-.818 0A5.5 5.5 0 0 0 2 9.5c0 2.3 1.5 4 3 5.5l5.508 5.332a2 2 0 0 0 2.57.352',
        key: 'c1obtn',
      },
    ],
  ],
  heart: [
    [
      'path',
      {
        d: 'M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5',
        key: 'mvr1a0',
      },
    ],
  ],
  heater: [
    ['path', { d: 'M11 8c2-3-2-3 0-6', key: '1ldv5m' }],
    ['path', { d: 'M15.5 8c2-3-2-3 0-6', key: '1otqoz' }],
    ['path', { d: 'M6 10h.01', key: '1lbq93' }],
    ['path', { d: 'M6 14h.01', key: 'zudwn7' }],
    ['path', { d: 'M10 16v-4', key: '1c25yv' }],
    ['path', { d: 'M14 16v-4', key: '1dkbt8' }],
    ['path', { d: 'M18 16v-4', key: '1yg9me' }],
    ['path', { d: 'M20 6a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h3', key: '1ubg90' }],
    ['path', { d: 'M5 20v2', key: '1abpe8' }],
    ['path', { d: 'M19 20v2', key: 'kqn6ft' }],
  ],
  helicopter: [
    ['path', { d: 'M11 17v4', key: '14wq8k' }],
    ['path', { d: 'M14 3v8a2 2 0 0 0 2 2h5.865', key: '12oo5h' }],
    ['path', { d: 'M17 17v4', key: 'hdt4hh' }],
    ['path', { d: 'M18 17a4 4 0 0 0 4-4 8 6 0 0 0-8-6 6 5 0 0 0-6 5v3a2 2 0 0 0 2 2z', key: 'yynif' }],
    ['path', { d: 'M2 10v5', key: 'sa5akn' }],
    ['path', { d: 'M6 3h16', key: '27qw71' }],
    ['path', { d: 'M7 21h14', key: '1ugz0u' }],
    ['path', { d: 'M8 13H2', key: '1thz1o' }],
  ],
  hexagon: [
    [
      'path',
      {
        d: 'M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16',
        key: 'bp440h',
      },
    ],
  ],
  highlighter: [
    ['path', { d: 'm9 11-6 6v3h9l3-3', key: '1a3l36' }],
    ['path', { d: 'm22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4', key: '14a9rk' }],
  ],
  'hiking-stick': [
    ['path', { d: 'M13.5 10.5 2 22', key: 't0ajqe' }],
    [
      'path',
      {
        d: 'M16.352 11.648a1.205 1.205 0 0 1-1.704 0l-2.296-2.296a1.205 1.205 0 0 1 0-1.704l.72-.72a2 2 0 0 1 1.022-.546l.599-.12a2 2 0 0 0 1.569-1.57l.12-.598a2 2 0 0 1 .546-1.022l.72-.72a1.205 1.205 0 0 1 1.704 0l2.296 2.296a1.205 1.205 0 0 1 0 1.704l-6.02 6.02a1 1 0 1 0 3 3l.201-.201A7.4 7.4 0 0 0 21 9.93V7',
        key: '1xifvb',
      },
    ],
    ['path', { d: 'm6 21-3-3', key: '1kwco5' }],
  ],
  'hockey-stick': [
    ['path', { d: 'M11 4v4c0 1.1-2.025 2-4.5 2S2 9.1 2 8V4', key: 'lexbbr' }],
    [
      'path',
      {
        d: 'M18.21 3.106a2 2 0 0 1 3.579 1.789l-6.895 13.789A6 6 0 0 1 9.529 22H4.5a1 1 0 0 1 0-5h5.528a2 2 0 0 0 1.788-1.105z',
        key: '1nfh9k',
      },
    ],
    ['path', { d: 'm18.59 11.295-3.578-1.789', key: '12onxe' }],
    ['path', { d: 'm20.79 6.895-3.578-1.789', key: '11qs8n' }],
    ['path', { d: 'M7 17v5', key: '1yj1jh' }],
    ['ellipse', { cx: '6.5', cy: '4', rx: '4.5', ry: '2', key: 'u5t2ln' }],
  ],
  hole: [
    ['path', { d: 'M2.57 14a10 6 0 0 1 18.86 0', key: 'u9eylu' }],
    ['ellipse', { cx: '12', cy: '12', rx: '10', ry: '6', key: 'swdkt4' }],
  ],
  'hop-off': [
    ['path', { d: 'M10.82 16.12c1.69.6 3.91.79 5.18.85.28.01.53-.09.7-.27', key: 'qyzcap' }],
    [
      'path',
      { d: 'M11.14 20.57c.52.24 2.44 1.12 4.08 1.37.46.06.86-.25.9-.71.12-1.52-.3-3.43-.5-4.28', key: 'y078lb' },
    ],
    ['path', { d: 'M16.13 21.05c1.65.63 3.68.84 4.87.91a.9.9 0 0 0 .7-.26', key: '1utre3' }],
    ['path', { d: 'M17.99 5.52a20.8 20.8 0 0 1 3.15 4.5.8.8 0 0 1-.68 1.13c-1.17.1-2.5.02-3.9-.25', key: '1ixlnr' }],
    ['path', { d: 'M20.57 11.14c.24.52 1.12 2.44 1.37 4.08.04.3-.08.59-.31.75', key: '1d1n4p' }],
    [
      'path',
      {
        d: 'M4.93 4.93a10 10 0 0 0-.67 13.4c.35.43.96.4 1.17-.12.69-1.71 1.07-5.07 1.07-6.71 1.34.45 3.1.9 4.88.62a.85.85 0 0 0 .48-.24',
        key: '9uv3tt',
      },
    ],
    [
      'path',
      { d: 'M5.52 17.99c1.05.95 2.91 2.42 4.5 3.15a.8.8 0 0 0 1.13-.68c.2-2.34-.33-5.3-1.57-8.28', key: '1292wz' },
    ],
    ['path', { d: 'M8.35 2.68a10 10 0 0 1 9.98 1.58c.43.35.4.96-.12 1.17-1.5.6-4.3.98-6.07 1.05', key: '7ozu9p' }],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
  ],
  hop: [
    ['path', { d: 'M10.82 16.12c1.69.6 3.91.79 5.18.85.55.03 1-.42.97-.97-.06-1.27-.26-3.5-.85-5.18', key: '18lxf1' }],
    [
      'path',
      {
        d: 'M11.5 6.5c1.64 0 5-.38 6.71-1.07.52-.2.55-.82.12-1.17A10 10 0 0 0 4.26 18.33c.35.43.96.4 1.17-.12.69-1.71 1.07-5.07 1.07-6.71 1.34.45 3.1.9 4.88.62a.88.88 0 0 0 .73-.74c.3-2.14-.15-3.5-.61-4.88',
        key: 'vtfxrw',
      },
    ],
    ['path', { d: 'M15.62 16.95c.2.85.62 2.76.5 4.28a.77.77 0 0 1-.9.7 16.6 16.6 0 0 1-4.08-1.36', key: 'ufvs7q' }],
    ['path', { d: 'M16.13 21.05c1.65.63 3.68.84 4.87.91a.9.9 0 0 0 .96-.96 17.7 17.7 0 0 0-.9-4.87', key: '6k6xxo' }],
    ['path', { d: 'M16.94 15.62c.86.2 2.77.62 4.29.5a.77.77 0 0 0 .7-.9 16.6 16.6 0 0 0-1.36-4.08', key: '1j79a7' }],
    ['path', { d: 'M17.99 5.52a20.8 20.8 0 0 1 3.15 4.5.8.8 0 0 1-.68 1.13c-2.33.2-5.3-.32-8.27-1.57', key: 'y7sps3' }],
    ['path', { d: 'M4.93 4.93 3 3a.7.7 0 0 1 0-1', key: 'x087yj' }],
    [
      'path',
      { d: 'M9.58 12.18c1.24 2.98 1.77 5.95 1.57 8.28a.8.8 0 0 1-1.13.68 20.8 20.8 0 0 1-4.5-3.15', key: 'ak4f9c' },
    ],
  ],
  hospital: [
    ['path', { d: 'M12 7v4', key: 'xawao1' }],
    ['path', { d: 'M14 21v-3a2 2 0 0 0-4 0v3', key: '1rgiei' }],
    ['path', { d: 'M14 9h-4', key: '1w2s2s' }],
    ['path', { d: 'M18 11h2a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2h2', key: '1tthqt' }],
    ['path', { d: 'M18 21V5a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16', key: 'dw4p4i' }],
  ],
  'hot-air-balloon': [
    ['path', { d: 'M11.5 18C10 15 9 12 9 9a3 7 0 0 1 6 0c0 3-1 6-2.5 9', key: 'kp3qpo' }],
    ['path', { d: 'M15 18c3-3 5-5 5-9A8 7 0 0 0 4 9c0 4 2 6 5 9', key: 'dn6qp0' }],
    ['path', { d: 'M15 18H9v3a1 1 0 0 0 1 1h4a1 1 0 0 0 1-1z', key: 'j2zuhx' }],
  ],
  hotel: [
    ['path', { d: 'M10 22v-6.57', key: '1wmca3' }],
    ['path', { d: 'M12 11h.01', key: 'z322tv' }],
    ['path', { d: 'M12 7h.01', key: '1ivr5q' }],
    ['path', { d: 'M14 15.43V22', key: '1q2vjd' }],
    ['path', { d: 'M15 16a5 5 0 0 0-6 0', key: 'o9wqvi' }],
    ['path', { d: 'M16 11h.01', key: 'xkw8gn' }],
    ['path', { d: 'M16 7h.01', key: '1kdx03' }],
    ['path', { d: 'M8 11h.01', key: '1dfujw' }],
    ['path', { d: 'M8 7h.01', key: '1vti4s' }],
    ['rect', { x: '4', y: '2', width: '16', height: '20', rx: '2', key: '1uxh74' }],
  ],
  'hourglass-cog': [
    ['path', { d: 'm14.305 19.53.923-.382', key: '3m78fa' }],
    ['path', { d: 'm15.228 16.852-.923-.383', key: 'npixar' }],
    ['path', { d: 'm16.852 15.228-.383-.923', key: '5xggr7' }],
    ['path', { d: 'm16.852 20.772-.383.924', key: 'dpfhf9' }],
    ['path', { d: 'M17 2v4.172a2 2 0 0 1-.586 1.414l-8.828 8.828A2 2 0 0 0 7 17.828V22', key: '1ps5j6' }],
    ['path', { d: 'm19.148 15.228.383-.923', key: '1reyyz' }],
    ['path', { d: 'm19.53 21.696-.382-.924', key: '1goivc' }],
    ['path', { d: 'm20.772 16.852.924-.383', key: 'htqkph' }],
    ['path', { d: 'm20.772 19.148.924.383', key: '9w9pjp' }],
    ['path', { d: 'M5 22h6.159', key: '56uwxb' }],
    ['path', { d: 'M5 2h14', key: 'pdyrp9' }],
    ['path', { d: 'M7 2v4.172a2 2 0 0 0 .586 1.414l5.188 5.188', key: 'ydx7yk' }],
    ['circle', { cx: '18', cy: '18', r: '3', key: '1xkwt0' }],
  ],
  hourglass: [
    ['path', { d: 'M5 22h14', key: 'ehvnwv' }],
    ['path', { d: 'M5 2h14', key: 'pdyrp9' }],
    ['path', { d: 'M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22', key: '1d314k' }],
    ['path', { d: 'M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2', key: '1vvvr6' }],
  ],
  'house-arrow-left': [
    [
      'path',
      {
        d: 'M12.343 21H5a2 2 0 0 1-2-2v-9a2 2 0 0 1 .709-1.527l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10.001v2.354',
        key: '1cb3ut',
      },
    ],
    ['path', { d: 'm18 15-3 3', key: 'jdi9qv' }],
    ['path', { d: 'M21 18h-6l3 3', key: 'nk643m' }],
    ['path', { d: 'M9 21v-8a1 1 0 0 1 1-.999h4a1 1 0 0 1 .857.485', key: '470jve' }],
  ],
  'house-arrow-right': [
    [
      'path',
      {
        d: 'M12.353 21H5a2 2 0 0 1-2-2v-9a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v2.344',
        key: '1xhuw0',
      },
    ],
    ['path', { d: 'M14.87 12.508A1 1 0 0 0 14 12h-4a1 1 0 0 0-1 1v8', key: 'vr9agn' }],
    ['path', { d: 'm17.999 21 3-3h-6', key: '42rnbv' }],
    ['path', { d: 'm20.999 18-3-3', key: '1hdy65' }],
  ],
  'house-cog': [
    [
      'path',
      {
        d: 'M10.584 21H5a2 2 0 0 1-2-2v-9a2 2 0 0 1 .709-1.527l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10.001v.583',
        key: '1u8yi8',
      },
    ],
    ['path', { d: 'M14 12h-4a1 1 0 0 0-1 1v8', key: 'j0boqa' }],
    ['path', { d: 'm14.305 19.53.923-.382', key: '3m78fa' }],
    ['path', { d: 'm15.229 16.852-.924-.383', key: 'qpfz85' }],
    ['path', { d: 'm16.852 15.228-.383-.923', key: '5xggr7' }],
    ['path', { d: 'm16.852 20.773-.383.924', key: '14cn6x' }],
    ['path', { d: 'm19.148 15.228.383-.923', key: '1reyyz' }],
    ['path', { d: 'm19.53 21.697-.382-.924', key: 'x9j19g' }],
    ['path', { d: 'm20.773 16.852.922-.383', key: '59dfo2' }],
    ['path', { d: 'm20.773 19.148.922.383', key: '1lk755' }],
    ['circle', { cx: '18', cy: '18', r: '3', key: '1xkwt0' }],
  ],
  'house-heart': [
    [
      'path',
      {
        d: 'M8.62 13.8A2.25 2.25 0 1 1 12 10.836a2.25 2.25 0 1 1 3.38 2.966l-2.626 2.856a.998.998 0 0 1-1.507 0z',
        key: 'n9s7kx',
      },
    ],
    [
      'path',
      {
        d: 'M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
        key: 'r6nss1',
      },
    ],
  ],
  'house-plug': [
    ['path', { d: 'M10 12V8.964', key: '1vll13' }],
    ['path', { d: 'M14 12V8.964', key: '1x3qvg' }],
    ['path', { d: 'M15 12a1 1 0 0 1 1 1v2a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2v-2a1 1 0 0 1 1-1z', key: 'ppykja' }],
    [
      'path',
      {
        d: 'M8.5 21H5a2 2 0 0 1-2-2v-9a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2h-5a2 2 0 0 1-2-2v-2',
        key: '365xoy',
      },
    ],
  ],
  'house-plus-center': [
    [
      'path',
      {
        d: 'M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
        key: 'r6nss1',
      },
    ],
    ['path', { d: 'M12 10v6', key: '1bos4e' }],
    ['path', { d: 'M9 13h6', key: '1uhe8q' }],
  ],
  'house-plus': [
    [
      'path',
      {
        d: 'M12.35 21H5a2 2 0 0 1-2-2v-9a2 2 0 0 1 .71-1.53l7-6a2 2 0 0 1 2.58 0l7 6A2 2 0 0 1 21 10v2.35',
        key: '8ek5ge',
      },
    ],
    ['path', { d: 'M14.8 12.4a1 1 0 0 0-.8-.4h-4a1 1 0 0 0-1 1v8', key: '1bpj2b' }],
    ['path', { d: 'M15 18h6', key: '3b3c90' }],
    ['path', { d: 'M18 15v6', key: '9wciyi' }],
  ],
  'house-wifi': [
    ['path', { d: 'M9.5 13.866a4 4 0 0 1 5 .01', key: '1wy54i' }],
    ['path', { d: 'M12 17h.01', key: 'p32p05' }],
    [
      'path',
      {
        d: 'M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
        key: 'r6nss1',
      },
    ],
    ['path', { d: 'M7 10.754a8 8 0 0 1 10 0', key: 'exoy2g' }],
  ],
  house: [
    ['path', { d: 'M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8', key: '5wwlr5' }],
    [
      'path',
      {
        d: 'M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
        key: 'r6nss1',
      },
    ],
  ],
  houses: [
    [
      'path',
      {
        d: 'm12.681 4.24.834-.715a1.45 1.45 0 0 1 1.88 0l5.09 4.364A1.45 1.45 0 0 1 21 9v6.546a1.45 1.45 0 0 1-1 1.381',
        key: '18sjk5',
      },
    ],
    [
      'path',
      {
        d: 'M15.485 11.889A1.45 1.45 0 0 1 16 13v6.546A1.454 1.454 0 0 1 14.546 21H4.364a1.454 1.454 0 0 1-1.454-1.454V13a1.45 1.45 0 0 1 .515-1.111l5.09-4.364a1.45 1.45 0 0 1 1.88 0z',
        key: '1rx65k',
      },
    ],
    ['path', { d: 'M7.41 20.546v-4a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v4', key: '1nhed0' }],
  ],
  'ice-cream-bowl': [
    ['path', { d: 'M12 17c5 0 8-2.69 8-6H4c0 3.31 3 6 8 6m-4 4h8m-4-3v3M5.14 11a3.5 3.5 0 1 1 6.71 0', key: '1uxfcu' }],
    ['path', { d: 'M12.14 11a3.5 3.5 0 1 1 6.71 0', key: '4k3m1s' }],
    ['path', { d: 'M15.5 6.5a3.5 3.5 0 1 0-7 0', key: 'zmuahr' }],
  ],
  'ice-cream-cone': [
    ['path', { d: 'm7 11 4.08 10.35a1 1 0 0 0 1.84 0L17 11', key: '1v6356' }],
    ['path', { d: 'M17 7A5 5 0 0 0 7 7', key: '151p3v' }],
    ['path', { d: 'M17 7a2 2 0 0 1 0 4H7a2 2 0 0 1 0-4', key: '1sdaij' }],
  ],
  'ice-skate': [
    [
      'path',
      {
        d: 'M12 3 6.45 4.585A2 2 0 0 0 5 6.51V16a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2 3 3 0 0 0-1.8-2.8L12 11l-3 1',
        key: '1occ7i',
      },
    ],
    ['path', { d: 'M12 2v9', key: 'bcmps9' }],
    ['path', { d: 'M12 7 9 8', key: '1lwz47' }],
    ['path', { d: 'M16 18v4', key: 'ksjh97' }],
    ['path', { d: 'M3 22h14c2.1 0 3.9-1.1 5-2.7', key: '11mhvv' }],
    ['path', { d: 'M8 18v4', key: '5vt7no' }],
  ],
  'id-card-lanyard': [
    ['path', { d: 'M13.5 8h-3', key: 'xvov4w' }],
    ['path', { d: 'm15 2-1 2h3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h3', key: '16uttc' }],
    ['path', { d: 'M16 22a4 4 0 0 0-8 0', key: '7a83pg' }],
    ['path', { d: 'm9 2 3 6', key: '1o7bd9' }],
    ['circle', { cx: '12', cy: '15', r: '3', key: 'g36mzq' }],
  ],
  'id-card': [
    ['path', { d: 'M13 19a4 4 0 0 0-8 0', key: 'dyctgp' }],
    ['path', { d: 'M16 10h2', key: '8sgtl7' }],
    ['path', { d: 'M16 14h2', key: 'epxaof' }],
    ['circle', { cx: '9', cy: '12', r: '3', key: 'u3jwor' }],
    ['rect', { x: '2', y: '5', width: '20', height: '14', rx: '2', key: 'qneu4z' }],
  ],
  'image-down': [
    [
      'path',
      {
        d: 'M10.3 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10l-3.1-3.1a2 2 0 0 0-2.814.014L6 21',
        key: '9csbqa',
      },
    ],
    ['path', { d: 'm14 19 3 3v-5.5', key: '9ldu5r' }],
    ['path', { d: 'm17 22 3-3', key: '1nkfve' }],
    ['circle', { cx: '9', cy: '9', r: '2', key: 'af1f0g' }],
  ],
  'image-exclamation-point': [
    ['path', { d: 'M16.99 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4', key: '1r1tui' }],
    ['path', { d: 'M17.286 11.49a2 2 0 0 0-2.2.424L6 21', key: '101l6f' }],
    ['path', { d: 'M20.99 13v4', key: '8bcrzv' }],
    ['path', { d: 'M20.99 21H21', key: '1le9ax' }],
    ['circle', { cx: '9', cy: '9', r: '2', key: 'af1f0g' }],
  ],
  'image-minus': [
    ['path', { d: 'M21 9v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7', key: 'm87ecr' }],
    ['line', { x1: '16', x2: '22', y1: '5', y2: '5', key: 'ez7e4s' }],
    ['circle', { cx: '9', cy: '9', r: '2', key: 'af1f0g' }],
    ['path', { d: 'm21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21', key: '1xmnt7' }],
  ],
  'image-off': [
    ['line', { x1: '2', x2: '22', y1: '2', y2: '22', key: 'a6p6uj' }],
    ['path', { d: 'M10.41 10.41a2 2 0 1 1-2.83-2.83', key: '1bzlo9' }],
    ['line', { x1: '13.5', x2: '6', y1: '13.5', y2: '21', key: '1q0aeu' }],
    ['line', { x1: '18', x2: '21', y1: '12', y2: '15', key: '5mozeu' }],
    ['path', { d: 'M3.59 3.59A2 2 0 0 0 3 5v14a2 2 0 0 0 2 2h14c.55 0 1.052-.22 1.41-.59', key: '1eqs72' }],
    ['path', { d: 'M21 15V5a2 2 0 0 0-2-2H9', key: '43el77' }],
  ],
  'image-play': [
    [
      'path',
      {
        d: 'M15 15.003a1 1 0 0 1 1.517-.859l4.997 2.997a1 1 0 0 1 0 1.718l-4.997 2.997a1 1 0 0 1-1.517-.86z',
        key: 'nrt1m3',
      },
    ],
    ['path', { d: 'M21 12.17V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h6', key: '99hgts' }],
    ['path', { d: 'm6 21 5-5', key: '1wyjai' }],
    ['circle', { cx: '9', cy: '9', r: '2', key: 'af1f0g' }],
  ],
  'image-plus': [
    ['path', { d: 'M16 5h6', key: '1vod17' }],
    ['path', { d: 'M19 2v6', key: '4bpg5p' }],
    ['path', { d: 'M21 11.5V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7.5', key: '1ue2ih' }],
    ['path', { d: 'm21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21', key: '1xmnt7' }],
    ['circle', { cx: '9', cy: '9', r: '2', key: 'af1f0g' }],
  ],
  'image-sparkles': [
    ['path', { d: 'M13 3h2', key: '15lsdi' }],
    ['path', { d: 'M14 2v2', key: '6buw04' }],
    ['path', { d: 'M18 6h4', key: '66u95g' }],
    ['path', { d: 'M20 4v4', key: '12zx5r' }],
    ['path', { d: 'M21 11.873V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4', key: '173kx6' }],
    ['path', { d: 'm6 21 9.086-9.086a2 2 0 0 1 2.828 0L21 15', key: '117yys' }],
    ['circle', { cx: '9', cy: '9', r: '2', key: 'af1f0g' }],
  ],
  'image-up': [
    [
      'path',
      {
        d: 'M10.3 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10l-3.1-3.1a2 2 0 0 0-2.814.014L6 21',
        key: '9csbqa',
      },
    ],
    ['path', { d: 'm14 19.5 3-3 3 3', key: '9vmjn0' }],
    ['path', { d: 'M17 22v-5.5', key: '1aa6fl' }],
    ['circle', { cx: '9', cy: '9', r: '2', key: 'af1f0g' }],
  ],
  'image-upscale': [
    ['path', { d: 'M16 3h5v5', key: '1806ms' }],
    ['path', { d: 'M17 21h2a2 2 0 0 0 2-2', key: '130fy9' }],
    ['path', { d: 'M21 12v3', key: '1wzk3p' }],
    ['path', { d: 'm21 3-5 5', key: '1g5oa7' }],
    ['path', { d: 'M3 7V5a2 2 0 0 1 2-2', key: 'kk3yz1' }],
    ['path', { d: 'm5 21 4.144-4.144a1.21 1.21 0 0 1 1.712 0L13 19', key: 'fyekpt' }],
    ['path', { d: 'M9 3h3', key: 'd52fa' }],
    ['rect', { x: '3', y: '11', width: '10', height: '10', rx: '1', key: '1wpmix' }],
  ],
  image: [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', ry: '2', key: '1m3agn' }],
    ['circle', { cx: '9', cy: '9', r: '2', key: 'af1f0g' }],
    ['path', { d: 'm21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21', key: '1xmnt7' }],
  ],
  images: [
    ['path', { d: 'm22 11-1.296-1.296a2.4 2.4 0 0 0-3.408 0L11 16', key: '9kzy35' }],
    ['path', { d: 'M4 8a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2', key: '1t0f0t' }],
    ['circle', { cx: '13', cy: '7', r: '1', fill: 'currentColor', key: '1obus6' }],
    ['rect', { x: '8', y: '2', width: '14', height: '14', rx: '2', key: '1gvhby' }],
  ],
  import: [
    ['path', { d: 'M12 3v12', key: '1x0j5s' }],
    ['path', { d: 'm8 11 4 4 4-4', key: '1dohi6' }],
    ['path', { d: 'M8 5H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-4', key: '1ywtjm' }],
  ],
  inbox: [
    ['polyline', { points: '22 12 16 12 14 15 10 15 8 12 2 12', key: 'o97t9d' }],
    [
      'path',
      {
        d: 'M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11',
        key: '1gpv7n',
      },
    ],
  ],
  'indian-rupee': [
    ['path', { d: 'm14 20-8-8h4c5.333 0 5.333-8 0-8', key: 'cvo5tb' }],
    ['path', { d: 'M6 4h12', key: '1x2ag7' }],
    ['path', { d: 'M6 8h12', key: '6g4wlu' }],
  ],
  infinity: [['path', { d: 'M6 16c5 0 7-8 12-8a4 4 0 0 1 0 8c-5 0-7-8-12-8a4 4 0 1 0 0 8', key: '18ogeb' }]],
  info: [
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
    ['path', { d: 'M12 16v-4', key: '1dtifu' }],
    ['path', { d: 'M12 8h.01', key: 'e9boi3' }],
  ],
  'inspection-panel': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['path', { d: 'M7 7h.01', key: '7u93v4' }],
    ['path', { d: 'M17 7h.01', key: '14a9sn' }],
    ['path', { d: 'M7 17h.01', key: '19xn7k' }],
    ['path', { d: 'M17 17h.01', key: '1sd3ek' }],
  ],
  italic: [
    ['line', { x1: '19', x2: '10', y1: '4', y2: '4', key: '15jd3p' }],
    ['line', { x1: '14', x2: '5', y1: '20', y2: '20', key: 'bu0au3' }],
    ['line', { x1: '15', x2: '9', y1: '4', y2: '20', key: 'uljnxc' }],
  ],
  'iteration-ccw': [
    ['path', { d: 'm16 14 4 4-4 4', key: 'hkso8o' }],
    ['path', { d: 'M20 10a8 8 0 1 0-8 8h8', key: '1bik7b' }],
  ],
  'iteration-cw': [
    ['path', { d: 'M4 10a8 8 0 1 1 8 8H4', key: 'svv66n' }],
    ['path', { d: 'm8 22-4-4 4-4', key: '6g7gki' }],
  ],
  'iv-bag': [
    ['path', { d: 'M12 18v2a2 2 0 0 0 2 2h6', key: 'u97bti' }],
    ['path', { d: 'M6 11c.72.5 1.44 1 3 1 3 0 3-2 6-2 1.56 0 2.28.5 3 1', key: 'h3dcr' }],
    [
      'path',
      {
        d: 'M9.293 3c.453 0 .887-.18 1.207-.5s.754-.5 1.207-.5h.586c.453 0 .887.18 1.207.5s.754.5 1.207.5H16a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z',
        key: '118brg',
      },
    ],
  ],
  jacket: [
    ['path', { d: 'M11 2a3 3 0 0 0-3 3c0 2.6 4 4.4 4 7 0-2.6 4-4.4 4-7a3 3 0 0 0-3-3', key: 'a5dusm' }],
    ['path', { d: 'M12 12v10', key: '1nesaz' }],
    ['path', { d: 'M18 10v10a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V10', key: '1ngq6w' }],
    ['path', { d: 'M18 17h-2', key: '1f2lds' }],
    ['path', { d: 'M18 20h3a1 1 0 0 0 1-1V9a7 7 0 0 0-7-7H9a7 7 0 0 0-7 7v10a1 1 0 0 0 1 1h3', key: '32360l' }],
    ['path', { d: 'M6 17h2', key: '1xtwvf' }],
  ],
  'japanese-yen': [
    ['path', { d: 'M12 12v8', key: '1by136' }],
    ['path', { d: 'm6 4 6 8 6-8', key: '15qpi5' }],
    ['path', { d: 'M8 13h8', key: '1s9po7' }],
    ['path', { d: 'M8 17h8', key: 'wh5c61' }],
  ],
  joystick: [
    ['path', { d: 'M21 17a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v2a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2z', key: '1bvpjn' }],
    ['path', { d: 'M6 15v-2', key: 'gd6mvg' }],
    ['path', { d: 'M12 15V9', key: '8c7uyn' }],
    ['circle', { cx: '12', cy: '6', r: '3', key: '1gm2ql' }],
  ],
  kanban: [
    ['path', { d: 'M5 3v14', key: '9nsxs2' }],
    ['path', { d: 'M12 3v8', key: '1h2ygw' }],
    ['path', { d: 'M19 3v18', key: '1sk56x' }],
  ],
  kayak: [
    ['path', { d: 'M18 17a1 1 0 0 0-1 1v1a2 2 0 1 0 2-2z', key: 'skzb1g' }],
    [
      'path',
      {
        d: 'M20.97 3.61a.45.45 0 0 0-.58-.58C10.2 6.6 6.6 10.2 3.03 20.39a.45.45 0 0 0 .58.58C13.8 17.4 17.4 13.8 20.97 3.61',
        key: 'cv9jm7',
      },
    ],
    ['path', { d: 'm6.707 6.707 10.586 10.586', key: 'd2l993' }],
    ['path', { d: 'M7 5a2 2 0 1 0-2 2h1a1 1 0 0 0 1-1z', key: 'i0et4n' }],
  ],
  'kazakh-tenge': [
    ['path', { d: 'M12 8v12', key: 'rrnztl' }],
    ['path', { d: 'M6 4h12', key: '1x2ag7' }],
    ['path', { d: 'M6 8h12', key: '6g4wlu' }],
  ],
  'key-round': [
    [
      'path',
      {
        d: 'M2.586 17.414A2 2 0 0 0 2 18.828V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.172a2 2 0 0 0 1.414-.586l.814-.814a6.5 6.5 0 1 0-4-4z',
        key: '1s6t7t',
      },
    ],
    ['circle', { cx: '16.5', cy: '7.5', r: '.5', fill: 'currentColor', key: 'w0ekpg' }],
  ],
  'key-square': [
    [
      'path',
      {
        d: 'M12.4 2.7a2.5 2.5 0 0 1 3.4 0l5.5 5.5a2.5 2.5 0 0 1 0 3.4l-3.7 3.7a2.5 2.5 0 0 1-3.4 0L8.7 9.8a2.5 2.5 0 0 1 0-3.4z',
        key: '165ttr',
      },
    ],
    ['path', { d: 'm14 7 3 3', key: '1r5n42' }],
    [
      'path',
      {
        d: 'm9.4 10.6-6.814 6.814A2 2 0 0 0 2 18.828V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.172a2 2 0 0 0 1.414-.586l.814-.814',
        key: '1ubxi2',
      },
    ],
  ],
  key: [
    ['path', { d: 'm2 21 9.6-9.6', key: '9l79m3' }],
    ['path', { d: 'm7.5 15.5 2.3 2.3a1 1 0 0 1 0 1.4l-2.1 2.1a1 1 0 0 1-1.4 0L4 19', key: 'fw8biw' }],
    ['circle', { cx: '15.5', cy: '7.5', r: '5.5', key: '4wxmhb' }],
  ],
  'keyboard-music': [
    ['rect', { width: '20', height: '16', x: '2', y: '4', rx: '2', key: '18n3k1' }],
    ['path', { d: 'M6 8h4', key: 'utf9t1' }],
    ['path', { d: 'M14 8h.01', key: '1primd' }],
    ['path', { d: 'M18 8h.01', key: 'emo2bl' }],
    ['path', { d: 'M2 12h20', key: '9i4pu4' }],
    ['path', { d: 'M6 12v4', key: 'dy92yo' }],
    ['path', { d: 'M10 12v4', key: '1fxnav' }],
    ['path', { d: 'M14 12v4', key: '1hft58' }],
    ['path', { d: 'M18 12v4', key: 'tjjnbz' }],
  ],
  'keyboard-off': [
    ['path', { d: 'M20 4a2 2 0 0 1 2 2', key: '1287wg' }],
    ['path', { d: 'M22 6v10.41', key: '8259q5' }],
    ['path', { d: 'M7 16h9', key: 't5njau' }],
    ['path', { d: 'M9.69 4H20', key: 'nyenu9' }],
    ['path', { d: 'M14 8h.01', key: '1primd' }],
    ['path', { d: 'M18 8h.01', key: 'emo2bl' }],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
    ['path', { d: 'M20 20H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2', key: 's23sx2' }],
    ['path', { d: 'M6 8h.01', key: 'x9i8wu' }],
    ['path', { d: 'M8 12h.01', key: 'czm47f' }],
  ],
  keyboard: [
    ['path', { d: 'M10 8h.01', key: '1r9ogq' }],
    ['path', { d: 'M12 12h.01', key: '1mp3jc' }],
    ['path', { d: 'M14 8h.01', key: '1primd' }],
    ['path', { d: 'M16 12h.01', key: '1l6xoz' }],
    ['path', { d: 'M18 8h.01', key: 'emo2bl' }],
    ['path', { d: 'M6 8h.01', key: 'x9i8wu' }],
    ['path', { d: 'M7 16h10', key: 'wp8him' }],
    ['path', { d: 'M8 12h.01', key: 'czm47f' }],
    ['rect', { width: '20', height: '16', x: '2', y: '4', rx: '2', key: '18n3k1' }],
  ],
  lambda: [
    ['path', { d: 'M11.38 10 5 20', key: '1y3u8v' }],
    ['path', { d: 'M19 18a2 2 0 0 1-2 2c-4.87-.003-5.052-16-10-16a2 2 0 0 0-2 2', key: 'xusxe9' }],
  ],
  'lamp-ceiling': [
    ['path', { d: 'M12 2v5', key: 'nd4vlx' }],
    ['path', { d: 'M14.829 15.998a3 3 0 1 1-5.658 0', key: '1pybiy' }],
    [
      'path',
      {
        d: 'M20.92 14.606A1 1 0 0 1 20 16H4a1 1 0 0 1-.92-1.394l3-7A1 1 0 0 1 7 7h10a1 1 0 0 1 .92.606z',
        key: 'ma1wor',
      },
    ],
  ],
  'lamp-desk': [
    [
      'path',
      {
        d: 'M10.293 2.293a1 1 0 0 1 1.414 0l2.5 2.5 5.994 1.227a1 1 0 0 1 .506 1.687l-7 7a1 1 0 0 1-1.687-.506l-1.227-5.994-2.5-2.5a1 1 0 0 1 0-1.414z',
        key: 'sb8slu',
      },
    ],
    ['path', { d: 'm14.207 4.793-3.414 3.414', key: 'm2x3oj' }],
    ['path', { d: 'M3 20a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v1a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z', key: '8b3myj' }],
    ['path', { d: 'm9.086 6.5-4.793 4.793a1 1 0 0 0-.18 1.17L7 18', key: '43s6cu' }],
  ],
  'lamp-floor': [
    ['path', { d: 'M12 10v12', key: '6ubwww' }],
    [
      'path',
      {
        d: 'M17.929 7.629A1 1 0 0 1 17 9H7a1 1 0 0 1-.928-1.371l2-5A1 1 0 0 1 9 2h6a1 1 0 0 1 .928.629z',
        key: '1o95gh',
      },
    ],
    ['path', { d: 'M9 22h6', key: '1rlq3v' }],
  ],
  'lamp-wall-down': [
    [
      'path',
      {
        d: 'M19.929 18.629A1 1 0 0 1 19 20H9a1 1 0 0 1-.928-1.371l2-5A1 1 0 0 1 11 13h6a1 1 0 0 1 .928.629z',
        key: 'u4w2d7',
      },
    ],
    ['path', { d: 'M6 3a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2H5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z', key: '15356w' }],
    ['path', { d: 'M8 6h4a2 2 0 0 1 2 2v5', key: '1m6m7x' }],
  ],
  'lamp-wall-up': [
    [
      'path',
      {
        d: 'M19.929 9.629A1 1 0 0 1 19 11H9a1 1 0 0 1-.928-1.371l2-5A1 1 0 0 1 11 4h6a1 1 0 0 1 .928.629z',
        key: '1uvrbf',
      },
    ],
    ['path', { d: 'M6 15a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2H5a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1z', key: '154r2a' }],
    ['path', { d: 'M8 18h4a2 2 0 0 0 2-2v-5', key: 'z9mbu0' }],
  ],
  lamp: [
    ['path', { d: 'M12 12v6', key: '3ahymv' }],
    [
      'path',
      {
        d: 'M4.077 10.615A1 1 0 0 0 5 12h14a1 1 0 0 0 .923-1.385l-3.077-7.384A2 2 0 0 0 15 2H9a2 2 0 0 0-1.846 1.23Z',
        key: '1l7kg2',
      },
    ],
    ['path', { d: 'M8 20a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v1a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1z', key: '1mmzpi' }],
  ],
  'land-plot': [
    ['path', { d: 'm12 8 6-3-6-3v10', key: 'mvpnpy' }],
    [
      'path',
      { d: 'm8 11.99-5.5 3.14a1 1 0 0 0 0 1.74l8.5 4.86a2 2 0 0 0 2 0l8.5-4.86a1 1 0 0 0 0-1.74L16 12', key: 'ek95tt' },
    ],
    ['path', { d: 'm6.49 12.85 11.02 6.3', key: '1kt42w' }],
    ['path', { d: 'M17.51 12.85 6.5 19.15', key: 'v55bdg' }],
  ],
  landmark: [
    ['path', { d: 'M10 18v-7', key: 'wt116b' }],
    [
      'path',
      { d: 'M11.119 2.205a2 2 0 0 1 1.762 0l7.84 3.846A.5.5 0 0 1 20.5 7h-17a.5.5 0 0 1-.22-.949z', key: 'yxxwt6' },
    ],
    ['path', { d: 'M14 18v-7', key: 'vav6t3' }],
    ['path', { d: 'M18 18v-7', key: 'aexdmj' }],
    ['path', { d: 'M3 22h18', key: '8prr45' }],
    ['path', { d: 'M6 18v-7', key: '1ivflk' }],
  ],
  languages: [
    ['path', { d: 'm5 8 6 6', key: '1wu5hv' }],
    ['path', { d: 'm4 14 6-6 2-3', key: '1k1g8d' }],
    ['path', { d: 'M2 5h12', key: 'or177f' }],
    ['path', { d: 'M7 2h1', key: '1t2jsx' }],
    ['path', { d: 'm22 22-5-10-5 10', key: 'don7ne' }],
    ['path', { d: 'M14 18h6', key: '1m8k6r' }],
  ],
  'laptop-minimal-check': [
    ['path', { d: 'M2 20h20', key: 'owomy5' }],
    ['path', { d: 'm9 10 2 2 4-4', key: '1gnqz4' }],
    ['rect', { x: '3', y: '4', width: '18', height: '12', rx: '2', key: '8ur36m' }],
  ],
  'laptop-minimal': [
    ['rect', { width: '18', height: '12', x: '3', y: '4', rx: '2', ry: '2', key: '1qhy41' }],
    ['line', { x1: '2', x2: '22', y1: '20', y2: '20', key: 'ni3hll' }],
  ],
  laptop: [
    [
      'path',
      {
        d: 'M18 5a2 2 0 0 1 2 2v8.526a2 2 0 0 0 .212.897l1.068 2.127a1 1 0 0 1-.9 1.45H3.62a1 1 0 0 1-.9-1.45l1.068-2.127A2 2 0 0 0 4 15.526V7a2 2 0 0 1 2-2z',
        key: '1pdavp',
      },
    ],
    ['path', { d: 'M20.054 15.987H3.946', key: '14rxg9' }],
  ],
  laser: [
    ['path', { d: 'm13 8 .95-.95', key: '1w28a0' }],
    ['path', { d: 'M13.95 16.95 13 16', key: '1aw54t' }],
    ['path', { d: 'M22 12h-9', key: '1wq8hv' }],
    ['path', { d: 'M4 12H2', key: 'rhcxmi' }],
    ['path', { d: 'M4.05 16.95 5 16', key: '1f9uwk' }],
    ['path', { d: 'm5 8-.95-.95', key: '1to6i7' }],
    ['path', { d: 'M9 12h.01', key: '157uk2' }],
    ['path', { d: 'M9 19v-2', key: 'anqm27' }],
    ['path', { d: 'M9 7V5', key: 'q7fpoa' }],
  ],
  'lasso-select': [
    ['path', { d: 'M7 22a5 5 0 0 1-2-4', key: 'umushi' }],
    ['path', { d: 'M7 16.93c.96.43 1.96.74 2.99.91', key: 'ybbtv3' }],
    ['path', { d: 'M3.34 14A6.8 6.8 0 0 1 2 10c0-4.42 4.48-8 10-8s10 3.58 10 8a7.2 7.2 0 0 1-.33 2', key: 'm27q2s' }],
    ['path', { d: 'M5 18a2 2 0 1 0 0-4 2 2 0 0 0 0 4', key: 'tnhm5i' }],
    [
      'path',
      {
        d: 'M14.33 22h-.09a.35.35 0 0 1-.24-.32v-10a.34.34 0 0 1 .33-.34c.08 0 .15.03.21.08l7.34 6a.33.33 0 0 1-.21.59h-4.49l-2.57 3.85a.35.35 0 0 1-.28.14',
        key: 'm3u7ex',
      },
    ],
  ],
  lasso: [
    ['path', { d: 'M3.704 14.467a10 8 0 1 1 3.115 2.375', key: 'wxgc5m' }],
    ['path', { d: 'M7 22a5 5 0 0 1-2-3.994', key: '1xp6a4' }],
    ['circle', { cx: '5', cy: '16', r: '2', key: '18csp3' }],
  ],
  'layer-arrow-down': [
    ['path', { d: 'M12 10v10', key: '1ogziz' }],
    ['path', { d: 'M22 10a1 1 0 0 1-.59.92l-5.077 2.308', key: '1yelo0' }],
    [
      'path',
      {
        d: 'M22.017 10.005a1 1 0 0 0-.597-.916l-8.59-3.91a2 2 0 0 0-1.66.001L2.6 9.08a1 1 0 0 0-.02 1.831l5.093 2.316',
        key: '11i7zv',
      },
    ],
    ['path', { d: 'm9 17 3 3 3-3', key: 'l18qqt' }],
  ],
  'layer-arrow-up': [
    ['path', { d: 'M12 14V4', key: '1t7zjg' }],
    [
      'path',
      {
        d: 'M7.674 10.774 2.58 13.09a1 1 0 0 0 0 1.822l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9a1 1 0 0 0 .59-.92 1 1 0 0 0-.59-.922l-5.078-2.308',
        key: '1qfhnh',
      },
    ],
    ['path', { d: 'm9 7 3-3 3 3', key: '8sjys4' }],
  ],
  'layers-2': [
    [
      'path',
      {
        d: 'M13 13.74a2 2 0 0 1-2 0L2.5 8.87a1 1 0 0 1 0-1.74L11 2.26a2 2 0 0 1 2 0l8.5 4.87a1 1 0 0 1 0 1.74z',
        key: '15q6uc',
      },
    ],
    [
      'path',
      {
        d: 'm20 14.285 1.5.845a1 1 0 0 1 0 1.74L13 21.74a2 2 0 0 1-2 0l-8.5-4.87a1 1 0 0 1 0-1.74l1.5-.845',
        key: 'byia6g',
      },
    ],
  ],
  'layers-arrow-down': [
    ['path', { d: 'M12 7v15', key: '1onnba' }],
    ['path', { d: 'M2 12a1 1 0 0 0 .58.91l5.093 2.316', key: 'afxhw7' }],
    ['path', { d: 'M22 12a1 1 0 0 1-.59.92l-5.077 2.308', key: '1knkqw' }],
    [
      'path',
      {
        d: 'M8 10.37 2.6 7.91a1 1 0 0 1 0-1.831l8.57-3.9a2 2 0 0 1 1.66.001l8.59 3.91a1 1 0 0 1 0 1.831l-5.392 2.45',
        key: '18yfnm',
      },
    ],
    ['path', { d: 'm9 19 3 3 3-3', key: '1fhphp' }],
  ],
  'layers-arrow-up': [
    ['path', { d: 'M12 12V2', key: '17ugg4' }],
    ['path', { d: 'M2 17.002a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9a1 1 0 0 0 .59-.92', key: '1i02kr' }],
    [
      'path',
      {
        d: 'M7.674 8.774 2.58 11.09a1 1 0 0 0 0 1.822l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9a1 1 0 0 0 .59-.92 1 1 0 0 0-.59-.922l-5.078-2.308',
        key: 'hgethe',
      },
    ],
    ['path', { d: 'm9 5 3-3 3 3', key: 'l8vdw6' }],
  ],
  'layers-minus': [
    [
      'path',
      {
        d: 'M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 .83.18 2 2 0 0 0 .83-.18l8.58-3.9a1 1 0 0 0 0-1.832z',
        key: 'tq134k',
      },
    ],
    ['path', { d: 'M16 17h6', key: '1ook5g' }],
    ['path', { d: 'M2.003 11.995a1 1 0 0 0 .597.915l8.58 3.91a2 2 0 0 0 .83.18', key: '8mjqed' }],
    [
      'path',
      { d: 'M2.003 16.995a1 1 0 0 0 .597.915l8.58 3.91a2 2 0 0 0 .83.18 2 2 0 0 0 .83-.18l2.11-.96', key: '7vwz41' },
    ],
    ['path', { d: 'M22.018 12.004a1 1 0 0 1-.598.916l-.177.08', key: 'bm5b9y' }],
  ],
  'layers-plus': [
    [
      'path',
      {
        d: 'M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 .83.18 2 2 0 0 0 .83-.18l8.58-3.9a1 1 0 0 0 0-1.831z',
        key: 'zzgyd3',
      },
    ],
    ['path', { d: 'M16 17h6', key: '1ook5g' }],
    ['path', { d: 'M19 14v6', key: '1ckrd5' }],
    ['path', { d: 'M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 .825.178', key: '1ia9y3' }],
    ['path', { d: 'M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l2.116-.962', key: 'jksky3' }],
  ],
  layers: [
    [
      'path',
      {
        d: 'M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z',
        key: 'zw3jo',
      },
    ],
    ['path', { d: 'M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12', key: '1wduqc' }],
    ['path', { d: 'M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17', key: 'kqbvx6' }],
  ],
  'layout-arrow-down': [
    ['rect', { width: '7', height: '7', x: '3', y: '3', rx: '1', key: '1g98yp' }],
    ['rect', { width: '7', height: '7', x: '3', y: '14', rx: '1', key: '1bb6yr' }],
    ['path', { d: 'M18 3v18', key: '1kvono' }],
    ['path', { d: 'm21 18-3 3-3-3', key: '1df7ah' }],
  ],
  'layout-arrow-right': [
    ['rect', { width: '7', height: '7', x: '3', y: '3', rx: '1', key: '1g98yp' }],
    ['rect', { width: '7', height: '7', x: '14', y: '3', rx: '1', key: '6d4xhi' }],
    ['path', { d: 'M3 18h18', key: '1h113x' }],
    ['path', { d: 'm18 21 3-3-3-3', key: 'y411s' }],
  ],
  'layout-dashboard': [
    ['rect', { width: '7', height: '9', x: '3', y: '3', rx: '1', key: '10lvy0' }],
    ['rect', { width: '7', height: '5', x: '14', y: '3', rx: '1', key: '16une8' }],
    ['rect', { width: '7', height: '9', x: '14', y: '12', rx: '1', key: '1hutg5' }],
    ['rect', { width: '7', height: '5', x: '3', y: '16', rx: '1', key: 'ldoo1y' }],
  ],
  'layout-freeform': [
    ['rect', { width: '7', height: '7', x: '3', y: '3', rx: '1', key: '1g98yp' }],
    ['rect', { width: '7', height: '7', x: '14', y: '4', rx: '1', key: 'n7b4zl' }],
    ['rect', { width: '7', height: '7', x: '4', y: '14', rx: '1', key: '1ngf42' }],
  ],
  'layout-grid-circles': [
    ['circle', { cx: '17.5', cy: '17.5', r: '3.5', key: 'w3z12y' }],
    ['circle', { cx: '17.5', cy: '6.5', r: '3.5', key: '1dwebm' }],
    ['circle', { cx: '6.5', cy: '17.5', r: '3.5', key: '1sut0i' }],
    ['circle', { cx: '6.5', cy: '6.5', r: '3.5', key: 'hiq0pm' }],
  ],
  'layout-grid-plus': [
    ['path', { d: 'M15 18h6', key: '3b3c90' }],
    ['path', { d: 'M18 15v6', key: '9wciyi' }],
    ['rect', { x: '14', y: '3', width: '7', height: '7', rx: '1', key: '1cmf6f' }],
    ['rect', { x: '3', y: '14', width: '7', height: '7', rx: '1', key: '1bkyp8' }],
    ['rect', { x: '3', y: '3', width: '7', height: '7', rx: '1', key: 'zi3rio' }],
  ],
  'layout-grid': [
    ['rect', { width: '7', height: '7', x: '3', y: '3', rx: '1', key: '1g98yp' }],
    ['rect', { width: '7', height: '7', x: '14', y: '3', rx: '1', key: '6d4xhi' }],
    ['rect', { width: '7', height: '7', x: '14', y: '14', rx: '1', key: 'nxv5o0' }],
    ['rect', { width: '7', height: '7', x: '3', y: '14', rx: '1', key: '1bb6yr' }],
  ],
  'layout-list': [
    ['rect', { width: '7', height: '7', x: '3', y: '3', rx: '1', key: '1g98yp' }],
    ['rect', { width: '7', height: '7', x: '3', y: '14', rx: '1', key: '1bb6yr' }],
    ['path', { d: 'M14 4h7', key: '3xa0d5' }],
    ['path', { d: 'M14 9h7', key: '1icrd9' }],
    ['path', { d: 'M14 15h7', key: '1mj8o2' }],
    ['path', { d: 'M14 20h7', key: '11slyb' }],
  ],
  'layout-panel-left': [
    ['rect', { width: '7', height: '18', x: '3', y: '3', rx: '1', key: '2obqm' }],
    ['rect', { width: '7', height: '7', x: '14', y: '3', rx: '1', key: '6d4xhi' }],
    ['rect', { width: '7', height: '7', x: '14', y: '14', rx: '1', key: 'nxv5o0' }],
  ],
  'layout-panel-top': [
    ['rect', { width: '18', height: '7', x: '3', y: '3', rx: '1', key: 'f1a2em' }],
    ['rect', { width: '7', height: '7', x: '3', y: '14', rx: '1', key: '1bb6yr' }],
    ['rect', { width: '7', height: '7', x: '14', y: '14', rx: '1', key: 'nxv5o0' }],
  ],
  'layout-template': [
    ['rect', { width: '18', height: '7', x: '3', y: '3', rx: '1', key: 'f1a2em' }],
    ['rect', { width: '9', height: '7', x: '3', y: '14', rx: '1', key: 'jqznyg' }],
    ['rect', { width: '5', height: '7', x: '16', y: '14', rx: '1', key: 'q5h2i8' }],
  ],
  leaf: [
    [
      'path',
      {
        d: 'M11 20a10 10 0 0 0 10-10 25.9 25.9 0 0 0-1.04-7.281 1 1 0 0 0-1.755-.325C15.833 5.5 13 5.5 9.8 6.1A7 7 0 0 0 11 20',
        key: 'fqyjic',
      },
    ],
    ['path', { d: 'M2 21a5 5 0 0 1 2.911-4.544C7.613 15.212 8.351 15.24 11 13', key: 'ccekbv' }],
  ],
  'leafy-green': [
    [
      'path',
      {
        d: 'M2 22c1.25-.987 2.27-1.975 3.9-2.2a5.56 5.56 0 0 1 3.8 1.5 4 4 0 0 0 6.187-2.353 3.5 3.5 0 0 0 3.69-5.116A3.5 3.5 0 0 0 20.95 8 3.5 3.5 0 1 0 16 3.05a3.5 3.5 0 0 0-5.831 1.373 3.5 3.5 0 0 0-5.116 3.69 4 4 0 0 0-2.348 6.155C3.499 15.42 4.409 16.712 4.2 18.1 3.926 19.743 3.014 20.732 2 22',
        key: '1134nt',
      },
    ],
    ['path', { d: 'M2 22 17 7', key: '1q7jp2' }],
  ],
  lectern: [
    [
      'path',
      {
        d: 'M15 13h4a2 2 0 0 0 1.901-1.38l1.057-4.333A1 1 0 0 0 21 6H3a1 1 0 0 0-.958 1.287L3.1 11.621A2 2 0 0 0 5.001 13h4',
        key: '652sg2',
      },
    ],
    ['path', { d: 'M15 22V11a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v11', key: '1m6dph' }],
    ['path', { d: 'M18 22H6', key: 'mg6kv4' }],
    ['path', { d: 'M18 6V3a1 1 0 0 0-1-1h-3', key: '1550fe' }],
  ],
  'lens-concave': [
    [
      'path',
      {
        d: 'M7 2a1 1 0 0 0-.8 1.6 14 14 0 0 1 0 16.8A1 1 0 0 0 7 22h10a1 1 0 0 0 .8-1.6 14 14 0 0 1 0-16.8A1 1 0 0 0 17 2z',
        key: '109j23',
      },
    ],
  ],
  'lens-convex': [
    [
      'path',
      {
        d: 'M13.433 2a1 1 0 0 1 .824.448 18 18 0 0 1 0 19.104 1 1 0 0 1-.824.448h-2.866a1 1 0 0 1-.824-.448 18 18 0 0 1 0-19.104A1 1 0 0 1 10.567 2z',
        key: 'cq67go',
      },
    ],
  ],
  lens: [
    ['path', { d: 'M15.725 7.296h.01', key: 'bv0cmm' }],
    ['path', { d: 'M6 12a6 6 0 0 1 6-6', key: 'yz4kf3' }],
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
  ],
  'letter-a': [
    ['path', { d: 'M17.117 14H6.883', key: '1jhv35' }],
    ['path', { d: 'm4 20 7.55-15.712a.5.5 0 0 1 .9 0L20 20', key: 'xqpnps' }],
  ],
  'letter-b': [['path', { d: 'M6 12h9a4 4 0 0 1 0 8H7a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h7a4 4 0 0 1 0 8', key: 'mg9rjx' }]],
  'letter-c': [['path', { d: 'M19 6.708a8 8 0 1 0 0 10.584', key: '1c9ros' }]],
  'letter-d': [
    ['path', { d: 'M11 4a8 8 0 0 1 0 16H6.406A.406.406 0 0 1 6 19.594V4.406A.406.406 0 0 1 6.406 4z', key: '1aailt' }],
  ],
  'letter-e': [
    ['path', { d: 'M18 4H7a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h11', key: '1x46l6' }],
    ['path', { d: 'M6 12h8', key: '1hdiqa' }],
  ],
  'letter-f': [
    ['path', { d: 'M6 12h8', key: '1hdiqa' }],
    ['path', { d: 'M6 20V5a1 1 0 0 1 1-1h11', key: '8ibdpx' }],
  ],
  'letter-g': [
    ['path', { d: 'M19 6.708a8 8 0 1 0-.526 11.126c.355-.333.526-.811.526-1.299V13a1 1 0 0 0-1-1h-4', key: 'y3u2kg' }],
  ],
  'letter-h': [
    ['path', { d: 'M18 20V4', key: 'o2hl4u' }],
    ['path', { d: 'M6 12h12', key: '8npq4p' }],
    ['path', { d: 'M6 20V4', key: '1w1bmo' }],
  ],
  'letter-i': [['path', { d: 'M12 20V4', key: '1c7xpo' }]],
  'letter-j': [['path', { d: 'M17 4v11a5 5 0 0 1-10 0', key: '4n08cf' }]],
  'letter-k': [
    ['path', { d: 'M17 4 6 15', key: '1n3nze' }],
    ['path', { d: 'M6 20V4', key: '1w1bmo' }],
    ['path', { d: 'm9 12 8 8', key: '1n0g11' }],
  ],
  'letter-l': [['path', { d: 'M6 4v15a1 1 0 0 0 1 1h11', key: 'zxxn6m' }]],
  'letter-m': [
    [
      'path',
      {
        d: 'M4 20V4.253a.25.25 0 0 1 .454-.144l6.727 9.467a1 1 0 0 0 1.63 0l6.735-9.468a.25.25 0 0 1 .454.145V20',
        key: 'ibq2wr',
      },
    ],
  ],
  'letter-n': [
    ['path', { d: 'M6 20V4.25a.25.25 0 0 1 .455-.143l11.09 15.786a.25.25 0 0 0 .455-.144V4', key: '1e6jw8' }],
  ],
  'letter-o': [['circle', { cx: '12', cy: '12', r: '8', key: '46899m' }]],
  'letter-p': [['path', { d: 'M6 12h8a4 4 0 0 0 0-8H7a1 1 0 0 0-1 1v15', key: 'i98ftj' }]],
  'letter-q': [
    ['circle', { cx: '12', cy: '12', r: '8', key: '46899m' }],
    ['path', { d: 'm20 20-5-5', key: '10l9ix' }],
  ],
  'letter-r': [
    ['path', { d: 'm10 12 8 8', key: 'o8ikc5' }],
    ['path', { d: 'M6 12h8a4 4 0 0 0 0-8H7a1 1 0 0 0-1 1v15', key: 'i98ftj' }],
  ],
  'letter-s': [['path', { d: 'M17 4h-7a4 4 0 0 0 0 8h4a4 4 0 0 1 0 8H6', key: '181xvl' }]],
  'letter-spacing': [
    ['path', { d: 'M15 14H9', key: 'u4f7rb' }],
    ['path', { d: 'M21 3v18', key: 'fnf4zc' }],
    ['path', { d: 'M3 3v18', key: 'k760nc' }],
    ['path', { d: 'm8 16 3.453-7.648a.6.6 0 0 1 1.094.001L16 16', key: '1i2yyw' }],
  ],
  'letter-t': [
    ['path', { d: 'M12 20V4', key: '1c7xpo' }],
    ['path', { d: 'M5 4h14', key: '12vcz2' }],
  ],
  'letter-u': [['path', { d: 'M6 4v10a6 6 0 0 0 12 0V4', key: '4ke6te' }]],
  'letter-v': [['path', { d: 'm6 4 5.765 15.835a.25.25 0 0 0 .47 0L18 4', key: 'fy9l3n' }]],
  'letter-w': [
    [
      'path',
      {
        d: 'm21 4-4.794 15.821a.25.25 0 0 1-.471.021l-3.503-8.685a.25.25 0 0 0-.464 0l-3.503 8.685a.25.25 0 0 1-.47-.021L3 4',
        key: '1hkozr',
      },
    ],
  ],
  'letter-x': [
    ['path', { d: 'M18 4 6 20', key: '1bmua5' }],
    ['path', { d: 'm6 4 12 16', key: 'muct2p' }],
  ],
  'letter-y': [
    ['path', { d: 'M12 12v8', key: '1by136' }],
    ['path', { d: 'm6 4 6 8 6-8', key: '15qpi5' }],
  ],
  'letter-z': [['path', { d: 'M6 4h11.5a.5.5 0 0 1 .387.817L6.114 19.183a.5.5 0 0 0 .387.817H18', key: 'xsw2be' }]],
  letters: [
    ['path', { d: 'M15 8H9', key: '1wjlh6' }],
    ['path', { d: 'M21 15.354a4 4 0 1 0 0 5.292', key: '16ri5p' }],
    ['path', { d: 'M3 18h4a2 2 0 0 1 0 4H3.5a.5.5 0 0 1-.5-.5v-7a.5.5 0 0 1 .5-.5H6a2 2 0 0 1 0 4', key: '1i8ja1' }],
    ['path', { d: 'm8 10 3.453-7.648a.6.6 0 0 1 1.094 0L16 10', key: '9dec7b' }],
  ],
  'library-big': [
    ['rect', { width: '8', height: '18', x: '3', y: '3', rx: '1', key: 'oynpb5' }],
    ['path', { d: 'M7 3v18', key: 'bbkbws' }],
    [
      'path',
      {
        d: 'M20.4 18.9c.2.5-.1 1.1-.6 1.3l-1.9.7c-.5.2-1.1-.1-1.3-.6L11.1 5.1c-.2-.5.1-1.1.6-1.3l1.9-.7c.5-.2 1.1.1 1.3.6Z',
        key: '1qboyk',
      },
    ],
  ],
  library: [
    ['path', { d: 'm16 6 4 14', key: 'ji33uf' }],
    ['path', { d: 'M12 6v14', key: '1n7gus' }],
    ['path', { d: 'M8 8v12', key: '1gg7y9' }],
    ['path', { d: 'M4 4v16', key: '6qkkli' }],
  ],
  'life-buoy': [
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
    ['path', { d: 'm4.93 4.93 4.24 4.24', key: '1ymg45' }],
    ['path', { d: 'm14.83 9.17 4.24-4.24', key: '1cb5xl' }],
    ['path', { d: 'm14.83 14.83 4.24 4.24', key: 'q42g0n' }],
    ['path', { d: 'm9.17 14.83-4.24 4.24', key: 'bqpfvv' }],
    ['circle', { cx: '12', cy: '12', r: '4', key: '4exip2' }],
  ],
  ligature: [
    ['path', { d: 'M14 12h2v8', key: 'c1fccl' }],
    ['path', { d: 'M14 20h4', key: 'lzx1xo' }],
    ['path', { d: 'M6 12h4', key: 'a4o3ry' }],
    ['path', { d: 'M6 20h4', key: '1i6q5t' }],
    ['path', { d: 'M8 20V8a4 4 0 0 1 7.464-2', key: 'wk9t6r' }],
  ],
  'lightbulb-off': [
    ['path', { d: 'M16.8 11.2c.8-.9 1.2-2 1.2-3.2a6 6 0 0 0-9.3-5', key: '1fkcox' }],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
    ['path', { d: 'M6.3 6.3a4.67 4.67 0 0 0 1.2 5.2c.7.7 1.3 1.5 1.5 2.5', key: '10m8kw' }],
    ['path', { d: 'M9 18h6', key: 'x1upvd' }],
    ['path', { d: 'M10 22h4', key: 'ceow96' }],
  ],
  lightbulb: [
    [
      'path',
      {
        d: 'M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5',
        key: '1gvzjb',
      },
    ],
    ['path', { d: 'M9 18h6', key: 'x1upvd' }],
    ['path', { d: 'M10 22h4', key: 'ceow96' }],
  ],
  lighthouse: [
    ['path', { d: 'M12 3V2', key: 'ar7q03' }],
    ['path', { d: 'M16.066 16.865 7 22l2-11V6a3 3 0 0 1 6 0v5l2 11', key: '1k14xu' }],
    ['path', { d: 'm19.792 4.5.866-.5', key: 'nm0czm' }],
    ['path', { d: 'm19.797 13.5.866.5', key: '1ywzlr' }],
    ['path', { d: 'M21 9h1', key: 'oh5ys' }],
    ['path', { d: 'M3 9H2', key: '1fr1tj' }],
    ['path', { d: 'm4.203 13.5-.866.5', key: 'oyimbp' }],
    ['path', { d: 'M4.208 4.5 3.342 4', key: 'lkiptw' }],
    ['path', { d: 'M5.5 22h13', key: '1mvt70' }],
    ['path', { d: 'm7.932 16.875 7.377-4.178', key: 'w78ch2' }],
    ['path', { d: 'M8 11h8', key: 'vwpz6n' }],
    ['path', { d: 'M8 7h8', key: 'i86dvs' }],
  ],
  'line-dot-bottom-vertical': [
    ['path', { d: 'M12 3v12', key: '1x0j5s' }],
    ['circle', { cx: '12', cy: '18', r: '3', key: '1mpf1b' }],
  ],
  'line-dot-left-horizontal': [
    ['path', { d: 'M9 12h12', key: 'nafxnq' }],
    ['circle', { cx: '6', cy: '12', r: '3', key: 'w7nqdw' }],
  ],
  'line-dot-right-horizontal': [
    ['path', { d: 'M3 12h12', key: '2fpt2k' }],
    ['circle', { cx: '18', cy: '12', r: '3', key: '1kchzo' }],
  ],
  'line-dot-top-vertical': [
    ['path', { d: 'M12 9v12', key: '10tdml' }],
    ['circle', { cx: '12', cy: '6', r: '3', key: '1gm2ql' }],
  ],
  'line-height': [
    ['path', { d: 'M15 14H9', key: 'u4f7rb' }],
    ['path', { d: 'M21 21H3', key: 'oafrgs' }],
    ['path', { d: 'M21 3H3', key: 'e9iw4c' }],
    ['path', { d: 'm8 16 3.453-7.648a.6.6 0 0 1 1.094.001L16 16', key: '1i2yyw' }],
  ],
  'line-squiggle': [
    ['path', { d: 'M7 3.5c5-2 7 2.5 3 4C1.5 10 2 15 5 16c5 2 9-10 14-7s.5 13.5-4 12c-5-2.5.5-11 6-2', key: '1lrphd' }],
  ],
  'line-style': [
    ['path', { d: 'M11 5h2', key: '1s6z07' }],
    ['path', { d: 'M15 12h6', key: 'upa0zy' }],
    ['path', { d: 'M19 5h2', key: 'fjylsg' }],
    ['path', { d: 'M3 12h6', key: 'ra68u1' }],
    ['path', { d: 'M3 19h18', key: 'awlh7x' }],
    ['path', { d: 'M3 5h2', key: '1qgu90' }],
  ],
  'link-broken': [
    ['path', { d: 'm11 6 1.5-1.5a5 5 0 0 1 8.415 3.51A5 5 0 0 1 19.5 11.5L18 13', key: 'ql50fw' }],
    ['path', { d: 'm13 18-1.5 1.5a5 5 0 0 1-8.415-3.51A5 5 0 0 1 4.5 12.5L6 11', key: 'sxqmtf' }],
    ['path', { d: 'M17 20v2', key: '1rnc9c' }],
    ['path', { d: 'M2 7h2', key: 'asdhe0' }],
    ['path', { d: 'M20 17h2', key: '1fpfkl' }],
    ['path', { d: 'M7 2v2', key: '1i4yhu' }],
  ],
  'link-horizontal-broken': [['path', { d: 'M15 7h2a5 5 0 0 1 0 10h-2m-6 0H7A5 5 0 0 1 7 7h2', key: '1re2ne' }]],
  'link-horizontal-off': [
    ['path', { d: 'M9 17H7A5 5 0 0 1 7 7', key: '10o201' }],
    ['path', { d: 'M15 7h2a5 5 0 0 1 4 8', key: '1d3206' }],
    ['line', { x1: '8', x2: '12', y1: '12', y2: '12', key: 'rvw6j4' }],
    ['line', { x1: '2', x2: '22', y1: '2', y2: '22', key: 'a6p6uj' }],
  ],
  'link-horizontal': [
    ['path', { d: 'M9 17H7A5 5 0 0 1 7 7h2', key: '8i5ue5' }],
    ['path', { d: 'M15 7h2a5 5 0 1 1 0 10h-2', key: '1b9ql8' }],
    ['line', { x1: '8', x2: '16', y1: '12', y2: '12', key: '1jonct' }],
  ],
  'link-interlocked': [
    ['path', { d: 'M10 13a5 5 0 0 0 7.54.54l2-2a5 5 0 0 0-7.07-7.07l-.72.71', key: '1jov97' }],
    ['path', { d: 'M14 11a5 5 0 0 0-7.54-.54l-2 2a5 5 0 0 0 7.07 7.07l.71-.71', key: 'tqw5d1' }],
  ],
  'link-off': [
    ['path', { d: 'M11.328 5.672 12.5 4.5a5 5 0 0 1 8.415 3.51A5 5 0 0 1 19.5 11.5l-1.172 1.172', key: '1wzsgw' }],
    ['path', { d: 'm13 18-1.5 1.5a5 5 0 0 1-8.415-3.51A5 5 0 0 1 4.5 12.5L6 11', key: 'sxqmtf' }],
    ['path', { d: 'M14.828 9.172 15 9', key: '1trvkc' }],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
    ['path', { d: 'm9 15 3-3', key: '88sc13' }],
  ],
  link: [
    ['path', { d: 'm11 6 1.5-1.5a5 5 0 0 1 8.415 3.51A5 5 0 0 1 19.5 11.5L18 13', key: 'ql50fw' }],
    ['path', { d: 'm13 18-1.5 1.5a5 5 0 0 1-8.415-3.51A5 5 0 0 1 4.5 12.5L6 11', key: 'sxqmtf' }],
    ['path', { d: 'm9 15 6-6', key: '1ygkhp' }],
  ],
  'list-check': [
    ['path', { d: 'M16 5H3', key: 'm91uny' }],
    ['path', { d: 'M16 12H3', key: '1a2rj7' }],
    ['path', { d: 'M11 19H3', key: 'zflm78' }],
    ['path', { d: 'm15 18 2 2 4-4', key: '1szwhi' }],
  ],
  'list-checks': [
    ['path', { d: 'M13 5h8', key: 'a7qcls' }],
    ['path', { d: 'M13 12h8', key: 'h98zly' }],
    ['path', { d: 'M13 19h8', key: 'c3s6r1' }],
    ['path', { d: 'm3 17 2 2 4-4', key: '1jhpwq' }],
    ['path', { d: 'm3 7 2 2 4-4', key: '1obspn' }],
  ],
  'list-chevrons-down-up': [
    ['path', { d: 'M3 5h8', key: '18g2rq' }],
    ['path', { d: 'M3 12h8', key: '1xfjp6' }],
    ['path', { d: 'M3 19h8', key: 'fpbke4' }],
    ['path', { d: 'm15 5 3 3 3-3', key: '1t4thf' }],
    ['path', { d: 'm15 19 3-3 3 3', key: 'y4ckd2' }],
  ],
  'list-chevrons-up-down': [
    ['path', { d: 'M3 5h8', key: '18g2rq' }],
    ['path', { d: 'M3 12h8', key: '1xfjp6' }],
    ['path', { d: 'M3 19h8', key: 'fpbke4' }],
    ['path', { d: 'm15 8 3-3 3 3', key: 'bc4io6' }],
    ['path', { d: 'm15 16 3 3 3-3', key: '9wmg1l' }],
  ],
  'list-clock': [
    ['path', { d: 'M17 13.5v1.7l1 .625', key: 'fb1hf8' }],
    ['path', { d: 'M3 12h5.341', key: '1ds8he' }],
    ['path', { d: 'M3 19h5.462', key: '14bcj3' }],
    ['path', { d: 'M3 5h18', key: '1u36vt' }],
    ['circle', { cx: '17', cy: '15', r: '5', key: '12a6kp' }],
  ],
  'list-collapse': [
    ['path', { d: 'M10 5h11', key: '1hkqpe' }],
    ['path', { d: 'M10 12h11', key: '6m4ad9' }],
    ['path', { d: 'M10 19h11', key: '14g2nv' }],
    ['path', { d: 'm3 10 3-3-3-3', key: 'i7pm08' }],
    ['path', { d: 'm3 20 3-3-3-3', key: '20gx1n' }],
  ],
  'list-end': [
    ['path', { d: 'M16 5H3', key: 'm91uny' }],
    ['path', { d: 'M16 12H3', key: '1a2rj7' }],
    ['path', { d: 'M9 19H3', key: 's61nz1' }],
    ['path', { d: 'm16 16-3 3 3 3', key: '117b85' }],
    ['path', { d: 'M21 5v12a2 2 0 0 1-2 2h-6', key: 'hey24a' }],
  ],
  'list-filter-plus': [
    ['path', { d: 'M12 5H2', key: '1o22fu' }],
    ['path', { d: 'M6 12h12', key: '8npq4p' }],
    ['path', { d: 'M9 19h6', key: '456am0' }],
    ['path', { d: 'M16 5h6', key: '1vod17' }],
    ['path', { d: 'M19 8V2', key: '1wcffq' }],
  ],
  'list-filter': [
    ['path', { d: 'M2 5h20', key: '1fs1ex' }],
    ['path', { d: 'M6 12h12', key: '8npq4p' }],
    ['path', { d: 'M9 19h6', key: '456am0' }],
  ],
  'list-indent-decrease': [
    ['path', { d: 'M21 5H11', key: 'us1j55' }],
    ['path', { d: 'M21 12H11', key: 'wd7e0v' }],
    ['path', { d: 'M21 19H11', key: 'saa85w' }],
    ['path', { d: 'm7 8-4 4 4 4', key: 'o5hrat' }],
  ],
  'list-indent-increase': [
    ['path', { d: 'M21 5H11', key: 'us1j55' }],
    ['path', { d: 'M21 12H11', key: 'wd7e0v' }],
    ['path', { d: 'M21 19H11', key: 'saa85w' }],
    ['path', { d: 'm3 8 4 4-4 4', key: '1a3j6y' }],
  ],
  'list-minus': [
    ['path', { d: 'M16 5H3', key: 'm91uny' }],
    ['path', { d: 'M11 12H3', key: '51ecnj' }],
    ['path', { d: 'M16 19H3', key: 'zzsher' }],
    ['path', { d: 'M21 12h-6', key: 'bt1uis' }],
  ],
  'list-music': [
    ['path', { d: 'M16 5H3', key: 'm91uny' }],
    ['path', { d: 'M11 12H3', key: '51ecnj' }],
    ['path', { d: 'M11 19H3', key: 'zflm78' }],
    ['path', { d: 'M21 16V5', key: 'yxg4q8' }],
    ['circle', { cx: '18', cy: '16', r: '3', key: '1hluhg' }],
  ],
  'list-ordered': [
    ['path', { d: 'M11 5h10', key: '1cz7ny' }],
    ['path', { d: 'M11 12h10', key: '1438ji' }],
    ['path', { d: 'M11 19h10', key: '11t30w' }],
    ['path', { d: 'M4 4h1v5', key: '10yrso' }],
    ['path', { d: 'M4 9h2', key: 'r1h2o0' }],
    ['path', { d: 'M6.5 20H3.4c0-1 2.6-1.925 2.6-3.5a1.5 1.5 0 0 0-2.6-1.02', key: 'xtkcd5' }],
  ],
  'list-plus': [
    ['path', { d: 'M16 5H3', key: 'm91uny' }],
    ['path', { d: 'M11 12H3', key: '51ecnj' }],
    ['path', { d: 'M16 19H3', key: 'zzsher' }],
    ['path', { d: 'M18 9v6', key: '1twb98' }],
    ['path', { d: 'M21 12h-6', key: 'bt1uis' }],
  ],
  'list-restart': [
    ['path', { d: 'M21 5H3', key: '1fi0y6' }],
    ['path', { d: 'M7 12H3', key: '13ou7f' }],
    ['path', { d: 'M7 19H3', key: 'wbqt3n' }],
    ['path', { d: 'M12 18a5 5 0 0 0 9-3 4.5 4.5 0 0 0-4.5-4.5c-1.33 0-2.54.54-3.41 1.41L11 14', key: 'qth677' }],
    ['path', { d: 'M11 10v4h4', key: '172dkj' }],
  ],
  'list-sort-ascending': [
    ['path', { d: 'M3 19h18', key: 'awlh7x' }],
    ['path', { d: 'M15 12H3', key: '6jk70r' }],
    ['path', { d: 'M9 5H3', key: '15j2za' }],
  ],
  'list-sort-descending': [
    ['path', { d: 'M15 12H3', key: '6jk70r' }],
    ['path', { d: 'M3 5h18', key: '1u36vt' }],
    ['path', { d: 'M9 19H3', key: 's61nz1' }],
  ],
  'list-start': [
    ['path', { d: 'M3 5h6', key: '1ltk0q' }],
    ['path', { d: 'M3 12h13', key: 'ppymz1' }],
    ['path', { d: 'M3 19h13', key: 'bpdczq' }],
    ['path', { d: 'm16 8-3-3 3-3', key: '1pjpp6' }],
    ['path', { d: 'M21 19V7a2 2 0 0 0-2-2h-6', key: '4zzq67' }],
  ],
  'list-todo': [
    ['path', { d: 'M13 5h8', key: 'a7qcls' }],
    ['path', { d: 'M13 12h8', key: 'h98zly' }],
    ['path', { d: 'M13 19h8', key: 'c3s6r1' }],
    ['path', { d: 'm3 17 2 2 4-4', key: '1jhpwq' }],
    ['rect', { x: '3', y: '4', width: '6', height: '6', rx: '1', key: 'cif1o7' }],
  ],
  'list-tree': [
    ['path', { d: 'M8 5h13', key: '1pao27' }],
    ['path', { d: 'M13 12h8', key: 'h98zly' }],
    ['path', { d: 'M13 19h8', key: 'c3s6r1' }],
    ['path', { d: 'M3 10a2 2 0 0 0 2 2h3', key: '1npucw' }],
    ['path', { d: 'M3 5v12a2 2 0 0 0 2 2h3', key: 'x1gjn2' }],
  ],
  'list-video': [
    ['path', { d: 'M21 5H3', key: '1fi0y6' }],
    ['path', { d: 'M10 12H3', key: '1ulcyk' }],
    ['path', { d: 'M10 19H3', key: '108z41' }],
    [
      'path',
      {
        d: 'M15 12.003a1 1 0 0 1 1.517-.859l4.997 2.997a1 1 0 0 1 0 1.718l-4.997 2.997a1 1 0 0 1-1.517-.86z',
        key: 'ms4nik',
      },
    ],
  ],
  'list-x-corner': [
    ['path', { d: 'm15 16 5 5', key: 'o2g3jo' }],
    ['path', { d: 'M16 12H3', key: '1a2rj7' }],
    ['path', { d: 'M16 5H3', key: 'm91uny' }],
    ['path', { d: 'm20 16-5 5', key: '1p45s7' }],
    ['path', { d: 'M3 19h8.5', key: '1nkwp5' }],
  ],
  'list-x': [
    ['path', { d: 'M16 5H3', key: 'm91uny' }],
    ['path', { d: 'M11 12H3', key: '51ecnj' }],
    ['path', { d: 'M16 19H3', key: 'zzsher' }],
    ['path', { d: 'm15.5 9.5 5 5', key: 'ytk86i' }],
    ['path', { d: 'm20.5 9.5-5 5', key: '17o44f' }],
  ],
  list: [
    ['path', { d: 'M3 5h.01', key: '18ugdj' }],
    ['path', { d: 'M3 12h.01', key: 'nlz23k' }],
    ['path', { d: 'M3 19h.01', key: 'noohij' }],
    ['path', { d: 'M8 5h13', key: '1pao27' }],
    ['path', { d: 'M8 12h13', key: '1za7za' }],
    ['path', { d: 'M8 19h13', key: 'm83p4d' }],
  ],
  'loader-circle': [['path', { d: 'M21 12a9 9 0 1 1-6.219-8.56', key: '13zald' }]],
  'loader-pinwheel': [
    ['path', { d: 'M17 3.34A5 5 0 1 1 12 12a5 5 0 1 0-5 8.66', key: 'j09qdg' }],
    ['path', { d: 'M22 12a5 5 0 0 1-10 0 5 5 0 0 0-10 0', key: '1b3abh' }],
    ['path', { d: 'M7 3.34A5 5 0 1 1 12 12a5 5 0 1 0 5 8.66', key: '1x22li' }],
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
  ],
  loader: [
    ['path', { d: 'M12 2v4', key: '3427ic' }],
    ['path', { d: 'm16.2 7.8 2.9-2.9', key: 'r700ao' }],
    ['path', { d: 'M18 12h4', key: 'wj9ykh' }],
    ['path', { d: 'm16.2 16.2 2.9 2.9', key: '1bxg5t' }],
    ['path', { d: 'M12 18v4', key: 'jadmvz' }],
    ['path', { d: 'm4.9 19.1 2.9-2.9', key: 'bwix9q' }],
    ['path', { d: 'M2 12h4', key: 'j09sii' }],
    ['path', { d: 'm4.9 4.9 2.9 2.9', key: 'giyufr' }],
  ],
  'locate-fixed': [
    ['line', { x1: '2', x2: '5', y1: '12', y2: '12', key: 'bvdh0s' }],
    ['line', { x1: '19', x2: '22', y1: '12', y2: '12', key: '1tbv5k' }],
    ['line', { x1: '12', x2: '12', y1: '2', y2: '5', key: '11lu5j' }],
    ['line', { x1: '12', x2: '12', y1: '19', y2: '22', key: 'x3vr5v' }],
    ['circle', { cx: '12', cy: '12', r: '7', key: 'fim9np' }],
    ['circle', { cx: '12', cy: '12', r: '3', key: '1v7zrd' }],
  ],
  'locate-off': [
    ['path', { d: 'M12 19v3', key: 'npa21l' }],
    ['path', { d: 'M12 2v3', key: 'qbqxhf' }],
    ['path', { d: 'M18.89 13.24a7 7 0 0 0-8.13-8.13', key: '1v9jrh' }],
    ['path', { d: 'M19 12h3', key: 'osuazr' }],
    ['path', { d: 'M2 12h3', key: '1wrr53' }],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
    ['path', { d: 'M7.05 7.05a7 7 0 0 0 9.9 9.9', key: 'rc5l2e' }],
  ],
  locate: [
    ['line', { x1: '2', x2: '5', y1: '12', y2: '12', key: 'bvdh0s' }],
    ['line', { x1: '19', x2: '22', y1: '12', y2: '12', key: '1tbv5k' }],
    ['line', { x1: '12', x2: '12', y1: '2', y2: '5', key: '11lu5j' }],
    ['line', { x1: '12', x2: '12', y1: '19', y2: '22', key: 'x3vr5v' }],
    ['circle', { cx: '12', cy: '12', r: '7', key: 'fim9np' }],
  ],
  'lock-keyhole-open': [
    ['circle', { cx: '12', cy: '16', r: '1', key: '1au0dj' }],
    ['rect', { width: '18', height: '12', x: '3', y: '10', rx: '2', key: 'l0tzu3' }],
    ['path', { d: 'M7 10V7a5 5 0 0 1 9.33-2.5', key: 'car5b7' }],
  ],
  'lock-keyhole': [
    ['circle', { cx: '12', cy: '16', r: '1', key: '1au0dj' }],
    ['rect', { x: '3', y: '10', width: '18', height: '12', rx: '2', key: '6s8ecr' }],
    ['path', { d: 'M7 10V7a5 5 0 0 1 10 0v3', key: '1pqi11' }],
  ],
  'lock-open': [
    ['rect', { width: '18', height: '11', x: '3', y: '11', rx: '2', ry: '2', key: '1w4ew1' }],
    ['path', { d: 'M7 11V7a5 5 0 0 1 9.9-1', key: '1mm8w8' }],
  ],
  lock: [
    ['rect', { width: '18', height: '11', x: '3', y: '11', rx: '2', ry: '2', key: '1w4ew1' }],
    ['path', { d: 'M7 11V7a5 5 0 0 1 10 0v4', key: 'fwvmzm' }],
  ],
  'log-in': [
    ['path', { d: 'm10 17 5-5-5-5', key: '1bsop3' }],
    ['path', { d: 'M15 12H3', key: '6jk70r' }],
    ['path', { d: 'M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4', key: 'u53s6r' }],
  ],
  'log-out': [
    ['path', { d: 'm16 17 5-5-5-5', key: '1bji2h' }],
    ['path', { d: 'M21 12H9', key: 'dn1m92' }],
    ['path', { d: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4', key: '1uf3rs' }],
  ],
  logs: [
    ['path', { d: 'M3 5h1', key: '1mv5vm' }],
    ['path', { d: 'M3 12h1', key: 'lp3yf2' }],
    ['path', { d: 'M3 19h1', key: 'w6f3n9' }],
    ['path', { d: 'M8 5h1', key: '1nxr5w' }],
    ['path', { d: 'M8 12h1', key: '1con00' }],
    ['path', { d: 'M8 19h1', key: 'k7p10e' }],
    ['path', { d: 'M13 5h8', key: 'a7qcls' }],
    ['path', { d: 'M13 12h8', key: 'h98zly' }],
    ['path', { d: 'M13 19h8', key: 'c3s6r1' }],
  ],
  lollipop: [
    ['circle', { cx: '11', cy: '11', r: '8', key: '4ej97u' }],
    ['path', { d: 'm21 21-4.3-4.3', key: '1qie3q' }],
    ['path', { d: 'M11 11a2 2 0 0 0 4 0 4 4 0 0 0-8 0 6 6 0 0 0 12 0', key: '107gwy' }],
  ],
  luggage: [
    ['path', { d: 'M6 20a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2', key: '1m57jg' }],
    ['path', { d: 'M8 18V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v14', key: '1l99gc' }],
    ['path', { d: 'M10 20h4', key: 'ni2waw' }],
    ['circle', { cx: '16', cy: '20', r: '2', key: '1vifvg' }],
    ['circle', { cx: '8', cy: '20', r: '2', key: 'ckkr5m' }],
  ],
  magnet: [
    ['path', { d: 'm12 15 4 4', key: 'lnac28' }],
    [
      'path',
      {
        d: 'M2.352 10.648a1.205 1.205 0 0 0 0 1.704l2.296 2.296a1.205 1.205 0 0 0 1.704 0l6.029-6.029a1 1 0 1 1 3 3l-6.029 6.029a1.205 1.205 0 0 0 0 1.704l2.296 2.296a1.205 1.205 0 0 0 1.704 0l6.365-6.367A1 1 0 0 0 8.716 4.282z',
        key: 'nlhkjb',
      },
    ],
    ['path', { d: 'm5 8 4 4', key: 'j6kj7e' }],
  ],
  'mail-badge': [
    ['path', { d: 'M22 7.7V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h8.25', key: '1a6dr2' }],
    ['path', { d: 'M12 12.996a1.94 1.94 0 0 1-1.03-.296L2 7', key: '15acam' }],
    [
      'path',
      {
        d: 'm20.69 16.479 1.29 4.88a.5.5 0 0 1-.698.591l-1.843-.849a1 1 0 0 0-.879.001l-1.846.85a.5.5 0 0 1-.692-.593l1.29-4.88',
        key: '1kx8o4',
      },
    ],
    ['circle', { cx: '19', cy: '14', r: '3', key: '9c2nho' }],
  ],
  'mail-check': [
    ['path', { d: 'M22 13V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v12c0 1.1.9 2 2 2h8', key: '12jkf8' }],
    ['path', { d: 'm22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7', key: '1ocrg3' }],
    ['path', { d: 'm16 19 2 2 4-4', key: '1b14m6' }],
  ],
  'mail-clock': [
    ['path', { d: 'M17 15.5v1.7l1 .625', key: '100ewj' }],
    ['path', { d: 'm22 7-2.244 1.43', key: 'iq8h97' }],
    ['path', { d: 'M22 9.516V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4.512', key: '1d52e8' }],
    ['path', { d: 'M9.62 11.848 2 7', key: 'yqmumz' }],
    ['circle', { cx: '17', cy: '17', r: '5', key: '1op1d2' }],
  ],
  'mail-dot': [
    ['path', { d: 'M12.674 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-4.675', key: 'p1lhjt' }],
    ['path', { d: 'm2 7 9 5.701a2 2 0 0 0 2 0l1.084-.686', key: '1fjuug' }],
    ['circle', { cx: '19', cy: '7', r: '3', key: '4p623i' }],
  ],
  'mail-exclamation-point': [
    ['path', { d: 'M22 10.5V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v12c0 1.1.9 2 2 2h12.5', key: 'e61zoh' }],
    ['path', { d: 'm22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7', key: '1ocrg3' }],
    ['path', { d: 'M20 14v4', key: '1hm744' }],
    ['path', { d: 'M20 22v.01', key: '12bgn6' }],
  ],
  'mail-minus': [
    ['path', { d: 'M22 15V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v12c0 1.1.9 2 2 2h8', key: 'fuxbkv' }],
    ['path', { d: 'm22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7', key: '1ocrg3' }],
    ['path', { d: 'M16 19h6', key: 'xwg31i' }],
  ],
  'mail-open': [
    [
      'path',
      {
        d: 'M21.2 8.4c.5.38.8.97.8 1.6v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V10a2 2 0 0 1 .8-1.6l8-6a2 2 0 0 1 2.4 0z',
        key: '1otn1a',
      },
    ],
    ['path', { d: 'm22 10-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 10', key: '1qfld7' }],
  ],
  'mail-pen': [
    [
      'path',
      {
        d: 'M15.363 17.634a2 2 0 0 0-.506.854l-.837 2.87a.5.5 0 0 0 .62.62l2.87-.837a2 2 0 0 0 .854-.506l3.013-3.009a1 1 0 1 0-3.004-3.004z',
        key: '1gszhz',
      },
    ],
    ['path', { d: 'M22 10.38V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h6.25', key: '8ljt81' }],
    ['path', { d: 'm22 7-8.991 5.727a2 2 0 0 1-2.009 0L2 7', key: '132q7q' }],
  ],
  'mail-plus': [
    ['path', { d: 'M22 13V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v12c0 1.1.9 2 2 2h8', key: '12jkf8' }],
    ['path', { d: 'm22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7', key: '1ocrg3' }],
    ['path', { d: 'M19 16v6', key: 'tddt3s' }],
    ['path', { d: 'M16 19h6', key: 'xwg31i' }],
  ],
  'mail-question-mark': [
    ['path', { d: 'M22 10.35V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12.3', key: '1sj23v' }],
    ['path', { d: 'm22 7-8.97 5.7a2 2 0 0 1-2.06 0L2 7', key: '1q08j2' }],
    ['path', { d: 'M20 18.5c.5-1 2-1 2-2.5a2 2 0 0 0-2-2 2.5 2.5 0 0 0-2 1', key: '1133oq' }],
    ['path', { d: 'M20 22h.01', key: 'mnuvyq' }],
  ],
  'mail-search': [
    ['path', { d: 'M22 12.5V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v12c0 1.1.9 2 2 2h7.5', key: 'w80f2v' }],
    ['path', { d: 'm22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7', key: '1ocrg3' }],
    ['path', { d: 'M18 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6', key: '118tu1' }],
    ['circle', { cx: '18', cy: '18', r: '3', key: '1xkwt0' }],
    ['path', { d: 'm22 22-1.5-1.5', key: '1x83k4' }],
  ],
  'mail-send': [
    [
      'path',
      {
        d: 'M21.317 14.035a.5.5 0 0 1 .649.647l-2.75 7a.5.5 0 0 1-.928.01l-1.012-2.428a1 1 0 0 0-.54-.54l-2.427-1.008a.5.5 0 0 1 .008-.927z',
        key: '1mfcm8',
      },
    ],
    ['path', { d: 'M22 10V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h6.93', key: '1as6ij' }],
    ['path', { d: 'm22 7-8.97 5.7a2 2 0 0 1-2.06 0L2 7', key: '1q08j2' }],
  ],
  'mail-x': [
    ['path', { d: 'M22 12.532V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h8.792', key: '8lpqwp' }],
    ['path', { d: 'm22 7-8.991 5.727a2 2 0 0 1-2.009 0L2 7', key: '132q7q' }],
    ['path', { d: 'm16.5 16.5 5 5', key: 'zc9lw7' }],
    ['path', { d: 'm21.5 16.5-5 5', key: '1empo3' }],
  ],
  mail: [
    ['path', { d: 'm22 7-8.991 5.727a2 2 0 0 1-2.009 0L2 7', key: '132q7q' }],
    ['rect', { x: '2', y: '4', width: '20', height: '16', rx: '2', key: 'izxlao' }],
  ],
  mailbox: [
    ['path', { d: 'M22 17a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9.5C2 7 4 5 6.5 5H18c2.2 0 4 1.8 4 4z', key: '15eup0' }],
    ['polyline', { points: '15,9 18,9 18,11', key: '1pm9c0' }],
    ['path', { d: 'M6.5 5C9 5 11 7 11 9.5V17a2 2 0 0 1-2 2', key: '15i455' }],
    ['line', { x1: '6', x2: '7', y1: '10', y2: '10', key: '1e2scm' }],
  ],
  mails: [
    ['path', { d: 'M17 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 1-1.732', key: '1vyzll' }],
    ['path', { d: 'm22 5.5-6.419 4.179a2 2 0 0 1-2.162 0L7 5.5', key: 'k7ramc' }],
    ['rect', { x: '7', y: '3', width: '15', height: '12', rx: '2', key: '17196g' }],
  ],
  mango: [
    ['path', { d: 'm17 6 3-3', key: 'kkrr7u' }],
    ['path', { d: 'M7 22a4 4 0 0 1-2.62-7.023A2 2 0 0 0 5 13.383V10a8 8 0 1 1 16 0A12 12 0 0 1 9 22z', key: '12d9is' }],
  ],
  'map-minus': [
    [
      'path',
      {
        d: 'm11 19-1.106-.552a2 2 0 0 0-1.788 0l-3.659 1.83A1 1 0 0 1 3 19.381V6.618a1 1 0 0 1 .553-.894l4.553-2.277a2 2 0 0 1 1.788 0l4.212 2.106a2 2 0 0 0 1.788 0l3.659-1.83A1 1 0 0 1 21 4.619V14',
        key: '40pylx',
      },
    ],
    ['path', { d: 'M15 5.764V14', key: '1bab71' }],
    ['path', { d: 'M21 18h-6', key: '139f0c' }],
    ['path', { d: 'M9 3.236v15', key: '1uimfh' }],
  ],
  'map-pin-check-inside': [
    [
      'path',
      {
        d: 'M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0',
        key: '1r0f0z',
      },
    ],
    ['path', { d: 'm9 10 2 2 4-4', key: '1gnqz4' }],
  ],
  'map-pin-check': [
    [
      'path',
      {
        d: 'M19.43 12.935c.357-.967.57-1.955.57-2.935a8 8 0 0 0-16 0c0 4.993 5.539 10.193 7.399 11.799a1 1 0 0 0 1.202 0 32 32 0 0 0 .813-.728',
        key: 'j81vmo',
      },
    ],
    ['circle', { cx: '12', cy: '10', r: '3', key: 'ilqhr7' }],
    ['path', { d: 'm16 18 2 2 4-4', key: '1mkfmb' }],
  ],
  'map-pin-house': [
    [
      'path',
      {
        d: 'M15 22a1 1 0 0 1-1-1v-4a1 1 0 0 1 .445-.832l3-2a1 1 0 0 1 1.11 0l3 2A1 1 0 0 1 22 17v4a1 1 0 0 1-1 1z',
        key: '1p1rcz',
      },
    ],
    ['path', { d: 'M18 10a8 8 0 0 0-16 0c0 4.993 5.539 10.193 7.399 11.799a1 1 0 0 0 .601.2', key: 'mcbcs9' }],
    ['path', { d: 'M18 22v-3', key: '1t1ugv' }],
    ['circle', { cx: '10', cy: '10', r: '3', key: '1ns7v1' }],
  ],
  'map-pin-minus-inside': [
    [
      'path',
      {
        d: 'M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0',
        key: '1r0f0z',
      },
    ],
    ['path', { d: 'M9 10h6', key: '9gxzsh' }],
  ],
  'map-pin-minus': [
    [
      'path',
      {
        d: 'M18.977 14C19.6 12.701 20 11.343 20 10a8 8 0 0 0-16 0c0 4.993 5.539 10.193 7.399 11.799a1 1 0 0 0 1.202 0 32 32 0 0 0 .824-.738',
        key: '11uxia',
      },
    ],
    ['circle', { cx: '12', cy: '10', r: '3', key: 'ilqhr7' }],
    ['path', { d: 'M16 18h6', key: '987eiv' }],
  ],
  'map-pin-off': [
    ['path', { d: 'M12.75 7.09a3 3 0 0 1 2.16 2.16', key: '1d4wjd' }],
    [
      'path',
      {
        d: 'M17.072 17.072c-1.634 2.17-3.527 3.912-4.471 4.727a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 1.432-4.568',
        key: '12yil7',
      },
    ],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
    ['path', { d: 'M8.475 2.818A8 8 0 0 1 20 10c0 1.183-.31 2.377-.81 3.533', key: 'lhrkcz' }],
    ['path', { d: 'M9.13 9.13a3 3 0 0 0 3.74 3.74', key: '13wojd' }],
  ],
  'map-pin-pen': [
    ['path', { d: 'M17.97 9.304A8 8 0 0 0 2 10c0 4.69 4.887 9.562 7.022 11.468', key: '1fahp3' }],
    [
      'path',
      {
        d: 'M21.378 16.626a1 1 0 0 0-3.004-3.004l-4.01 4.012a2 2 0 0 0-.506.854l-.837 2.87a.5.5 0 0 0 .62.62l2.87-.837a2 2 0 0 0 .854-.506z',
        key: '1817ys',
      },
    ],
    ['circle', { cx: '10', cy: '10', r: '3', key: '1ns7v1' }],
  ],
  'map-pin-plus-inside': [
    [
      'path',
      {
        d: 'M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0',
        key: '1r0f0z',
      },
    ],
    ['path', { d: 'M12 7v6', key: 'lw1j43' }],
    ['path', { d: 'M9 10h6', key: '9gxzsh' }],
  ],
  'map-pin-plus': [
    [
      'path',
      {
        d: 'M19.914 11.105A7 7 0 0 0 20 10a8 8 0 0 0-16 0c0 4.993 5.539 10.193 7.399 11.799a1 1 0 0 0 1.202 0 32 32 0 0 0 .824-.738',
        key: 'zd90m',
      },
    ],
    ['circle', { cx: '12', cy: '10', r: '3', key: 'ilqhr7' }],
    ['path', { d: 'M16 18h6', key: '987eiv' }],
    ['path', { d: 'M19 15v6', key: '10aioa' }],
  ],
  'map-pin-search': [
    [
      'path',
      {
        d: 'M12.248 21.969a1 1 0 0 1-.849-.17C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0q-.001.63-.112 1.262',
        key: '1one8l',
      },
    ],
    ['path', { d: 'm22 22-1.88-1.88', key: '1bgjp0' }],
    ['circle', { cx: '12', cy: '10', r: '3', key: 'ilqhr7' }],
    ['circle', { cx: '18', cy: '18', r: '3', key: '1xkwt0' }],
  ],
  'map-pin-x-inside': [
    [
      'path',
      {
        d: 'M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0',
        key: '1r0f0z',
      },
    ],
    ['path', { d: 'm14.5 7.5-5 5', key: '3lb6iw' }],
    ['path', { d: 'm9.5 7.5 5 5', key: 'ko136h' }],
  ],
  'map-pin-x': [
    [
      'path',
      {
        d: 'M19.752 11.901A7.8 7.8 0 0 0 20 10a8 8 0 0 0-16 0c0 4.993 5.539 10.193 7.399 11.799a1 1 0 0 0 1.202 0l.09-.077',
        key: '15r5lr',
      },
    ],
    ['circle', { cx: '12', cy: '10', r: '3', key: 'ilqhr7' }],
    ['path', { d: 'm21.5 15.5-5 5', key: '11iqnx' }],
    ['path', { d: 'm21.5 20.5-5-5', key: '1bylgx' }],
  ],
  'map-pin': [
    [
      'path',
      {
        d: 'M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0',
        key: '1r0f0z',
      },
    ],
    ['circle', { cx: '12', cy: '10', r: '3', key: 'ilqhr7' }],
  ],
  'map-pinned': [
    [
      'path',
      {
        d: 'M18 8c0 3.613-3.869 7.429-5.393 8.795a1 1 0 0 1-1.214 0C9.87 15.429 6 11.613 6 8a6 6 0 0 1 12 0',
        key: '11u0oz',
      },
    ],
    [
      'path',
      {
        d: 'M4.474 15h-.197a1 1 0 0 0-.969.753l-1.097 4.35a1.5 1.5 0 0 0 1.444 1.898L20.344 22a1.5 1.5 0 0 0 1.446-1.897l-1.098-4.35a1 1 0 0 0-.969-.753h-.197',
        key: '1opfpa',
      },
    ],
    ['circle', { cx: '12', cy: '8', r: '2', key: '1822b1' }],
  ],
  'map-plus': [
    [
      'path',
      {
        d: 'm11 19-1.106-.552a2 2 0 0 0-1.788 0l-3.659 1.83A1 1 0 0 1 3 19.381V6.618a1 1 0 0 1 .553-.894l4.553-2.277a2 2 0 0 1 1.788 0l4.212 2.106a2 2 0 0 0 1.788 0l3.659-1.83A1 1 0 0 1 21 4.619V12',
        key: 'svfegj',
      },
    ],
    ['path', { d: 'M15 5.764V12', key: '1ocw4k' }],
    ['path', { d: 'M18 15v6', key: '9wciyi' }],
    ['path', { d: 'M21 18h-6', key: '139f0c' }],
    ['path', { d: 'M9 3.236v15', key: '1uimfh' }],
  ],
  map: [
    [
      'path',
      {
        d: 'M14.106 5.553a2 2 0 0 0 1.788 0l3.659-1.83A1 1 0 0 1 21 4.619v12.764a1 1 0 0 1-.553.894l-4.553 2.277a2 2 0 0 1-1.788 0l-4.212-2.106a2 2 0 0 0-1.788 0l-3.659 1.83A1 1 0 0 1 3 19.381V6.618a1 1 0 0 1 .553-.894l4.553-2.277a2 2 0 0 1 1.788 0z',
        key: '169xi5',
      },
    ],
    ['path', { d: 'M15 5.764v15', key: '1pn4in' }],
    ['path', { d: 'M9 3.236v15', key: '1uimfh' }],
  ],
  'margin-bottom': [
    ['rect', { x: '9', y: '9', width: '6', height: '6', rx: '1', key: '1ssd4o' }],
    ['path', { d: 'M3 21h18', key: 'itz85i' }],
  ],
  'margin-horizontal': [
    ['rect', { x: '9', y: '9', width: '6', height: '6', rx: '1', key: '1ssd4o' }],
    ['path', { d: 'M21 3v18', key: 'fnf4zc' }],
    ['path', { d: 'M3 3v18', key: 'k760nc' }],
  ],
  'margin-left': [
    ['rect', { x: '9', y: '9', width: '6', height: '6', rx: '1', key: '1ssd4o' }],
    ['path', { d: 'M3 3v18', key: 'k760nc' }],
  ],
  'margin-right': [
    ['rect', { x: '9', y: '9', width: '6', height: '6', rx: '1', key: '1ssd4o' }],
    ['path', { d: 'M21 3v18', key: 'fnf4zc' }],
  ],
  'margin-top': [
    ['rect', { x: '9', y: '9', width: '6', height: '6', rx: '1', key: '1ssd4o' }],
    ['path', { d: 'M3 3h18', key: 'o7r712' }],
  ],
  'margin-vertical': [
    ['rect', { x: '9', y: '9', width: '6', height: '6', rx: '1', key: '1ssd4o' }],
    ['path', { d: 'M3 21h18', key: 'itz85i' }],
    ['path', { d: 'M3 3h18', key: 'o7r712' }],
  ],
  margin: [
    ['rect', { x: '9', y: '9', width: '6', height: '6', rx: '1', key: '1ssd4o' }],
    ['path', { d: 'M21 6v12', key: '1ds1q4' }],
    ['path', { d: 'M3 6v12', key: '1g9i2g' }],
    ['path', { d: 'M6 21h12', key: '4dkmi1' }],
    ['path', { d: 'M6 3h12', key: 'ggurg9' }],
  ],
  'mars-stroke': [
    ['path', { d: 'm14 6 4 4', key: '1q72g9' }],
    ['path', { d: 'M17 3h4v4', key: '19p9u1' }],
    ['path', { d: 'm21 3-7.75 7.75', key: '1cjbfd' }],
    ['circle', { cx: '9', cy: '15', r: '6', key: 'bx5svt' }],
  ],
  mars: [
    ['path', { d: 'M16 3h5v5', key: '1806ms' }],
    ['path', { d: 'm21 3-6.75 6.75', key: 'pv0uzu' }],
    ['circle', { cx: '10', cy: '14', r: '6', key: '1qwbdc' }],
  ],
  martini: [
    ['path', { d: 'M12 12 4.207 4.207A.707.707 0 0 1 4.707 3h14.586a.707.707 0 0 1 .5 1.207z', key: 'vxdekd' }],
    ['path', { d: 'M12 12v10', key: '1nesaz' }],
    ['path', { d: 'M7 22h10', key: '10w4w3' }],
  ],
  'maximize-2': [
    ['path', { d: 'M15 3h6v6', key: '1q9fwt' }],
    ['path', { d: 'm21 3-7 7', key: '1l2asr' }],
    ['path', { d: 'm3 21 7-7', key: 'tjx5ai' }],
    ['path', { d: 'M9 21H3v-6', key: 'wtvkvv' }],
  ],
  maximize: [
    ['path', { d: 'M8 3H5a2 2 0 0 0-2 2v3', key: '1dcmit' }],
    ['path', { d: 'M21 8V5a2 2 0 0 0-2-2h-3', key: '1e4gt3' }],
    ['path', { d: 'M3 16v3a2 2 0 0 0 2 2h3', key: 'wsl5sc' }],
    ['path', { d: 'M16 21h3a2 2 0 0 0 2-2v-3', key: '18trek' }],
  ],
  medal: [
    [
      'path',
      {
        d: 'M7.21 15 2.66 7.14a2 2 0 0 1 .13-2.2L4.4 2.8A2 2 0 0 1 6 2h12a2 2 0 0 1 1.6.8l1.6 2.14a2 2 0 0 1 .14 2.2L16.79 15',
        key: '143lza',
      },
    ],
    ['path', { d: 'M11 12 5.12 2.2', key: 'qhuxz6' }],
    ['path', { d: 'm13 12 5.88-9.8', key: 'hbye0f' }],
    ['path', { d: 'M8 7h8', key: 'i86dvs' }],
    ['circle', { cx: '12', cy: '17', r: '5', key: 'qbz8iq' }],
    ['path', { d: 'M12 18v-2h-.5', key: 'fawc4q' }],
  ],
  'megaphone-off': [
    ['path', { d: 'M11.636 6A13 13 0 0 0 19.4 3.2 1 1 0 0 1 21 4v11.344', key: 'bycexp' }],
    ['path', { d: 'M14.378 14.357A13 13 0 0 0 11 14H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h1', key: '1t17s6' }],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
    ['path', { d: 'M6 14a12 12 0 0 0 2.4 7.2 2 2 0 0 0 3.2-2.4A8 8 0 0 1 10 14', key: '1853fq' }],
    ['path', { d: 'M8 8v6', key: 'aieo6v' }],
  ],
  megaphone: [
    [
      'path',
      {
        d: 'M11 6a13 13 0 0 0 8.4-2.8A1 1 0 0 1 21 4v12a1 1 0 0 1-1.6.8A13 13 0 0 0 11 14H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z',
        key: 'q8bfy3',
      },
    ],
    ['path', { d: 'M6 14a12 12 0 0 0 2.4 7.2 2 2 0 0 0 3.2-2.4A8 8 0 0 1 10 14', key: '1853fq' }],
    ['path', { d: 'M8 6v8', key: '15ugcq' }],
  ],
  'memory-stick': [
    ['path', { d: 'M12 12v-2', key: 'fwoke6' }],
    ['path', { d: 'M12 18v-2', key: 'qj6yno' }],
    ['path', { d: 'M16 12v-2', key: 'heuere' }],
    ['path', { d: 'M16 18v-2', key: 's1ct0w' }],
    ['path', { d: 'M2 11h1.5', key: '15p63e' }],
    ['path', { d: 'M20 18v-2', key: '12ehxp' }],
    ['path', { d: 'M20.5 11H22', key: 'khsy7a' }],
    ['path', { d: 'M4 18v-2', key: '1c3oqr' }],
    ['path', { d: 'M8 12v-2', key: '1mwtfd' }],
    ['path', { d: 'M8 18v-2', key: 'qcmpov' }],
    ['rect', { x: '2', y: '6', width: '20', height: '10', rx: '2', key: '1qcswk' }],
  ],
  menu: [
    ['path', { d: 'M4 5h16', key: '1tepv9' }],
    ['path', { d: 'M4 12h16', key: '1lakjw' }],
    ['path', { d: 'M4 19h16', key: '1djgab' }],
  ],
  merge: [
    ['path', { d: 'm8 6 4-4 4 4', key: 'ybng9g' }],
    ['path', { d: 'M12 2v10.3a4 4 0 0 1-1.172 2.872L4 22', key: '1hyw0i' }],
    ['path', { d: 'm20 22-5-5', key: '1m27yz' }],
  ],
  'message-circle-check': [
    [
      'path',
      {
        d: 'M2.992 16.342a2 2 0 0 1 .094 1.167l-1.065 3.29a1 1 0 0 0 1.236 1.168l3.413-.998a2 2 0 0 1 1.099.092 10 10 0 1 0-4.777-4.719',
        key: '1sd12s',
      },
    ],
    ['path', { d: 'm16 9-5.5 5.5L8 12', key: 'xofnsj' }],
  ],
  'message-circle-code': [
    ['path', { d: 'm10 9-3 3 3 3', key: '1oro0q' }],
    ['path', { d: 'm14 15 3-3-3-3', key: 'bz13h7' }],
    [
      'path',
      {
        d: 'M2.992 16.342a2 2 0 0 1 .094 1.167l-1.065 3.29a1 1 0 0 0 1.236 1.168l3.413-.998a2 2 0 0 1 1.099.092 10 10 0 1 0-4.777-4.719',
        key: '1sd12s',
      },
    ],
  ],
  'message-circle-dashed-check': [
    ['path', { d: 'M10.1 2.182a10 10 0 0 1 3.8 0', key: '5ilxe3' }],
    ['path', { d: 'M13.9 21.818a10 10 0 0 1-3.8 0', key: '11zvb9' }],
    ['path', { d: 'M17.609 3.72a10 10 0 0 1 2.69 2.7', key: 'jiglxs' }],
    ['path', { d: 'M2.182 13.9a10 10 0 0 1 0-3.8', key: 'c0bmvh' }],
    ['path', { d: 'M20.28 17.61a10 10 0 0 1-2.7 2.69', key: 'elg7ff' }],
    ['path', { d: 'M21.818 10.1a10 10 0 0 1 0 3.8', key: 'qkgqxc' }],
    ['path', { d: 'M3.721 6.391a10 10 0 0 1 2.7-2.69', key: '1mcia2' }],
    ['path', { d: 'm6.163 21.117-2.906.85a1 1 0 0 1-1.236-1.169l.965-2.98', key: '1qsu07' }],
    ['path', { d: 'm16 9-5.5 5.5L8 12', key: 'xofnsj' }],
  ],
  'message-circle-dashed': [
    ['path', { d: 'M10.1 2.182a10 10 0 0 1 3.8 0', key: '5ilxe3' }],
    ['path', { d: 'M13.9 21.818a10 10 0 0 1-3.8 0', key: '11zvb9' }],
    ['path', { d: 'M17.609 3.72a10 10 0 0 1 2.69 2.7', key: 'jiglxs' }],
    ['path', { d: 'M2.182 13.9a10 10 0 0 1 0-3.8', key: 'c0bmvh' }],
    ['path', { d: 'M20.28 17.61a10 10 0 0 1-2.7 2.69', key: 'elg7ff' }],
    ['path', { d: 'M21.818 10.1a10 10 0 0 1 0 3.8', key: 'qkgqxc' }],
    ['path', { d: 'M3.721 6.391a10 10 0 0 1 2.7-2.69', key: '1mcia2' }],
    ['path', { d: 'm6.163 21.117-2.906.85a1 1 0 0 1-1.236-1.169l.965-2.98', key: '1qsu07' }],
  ],
  'message-circle-exclamation-point': [
    [
      'path',
      {
        d: 'M2.992 16.342a2 2 0 0 1 .094 1.167l-1.065 3.29a1 1 0 0 0 1.236 1.168l3.413-.998a2 2 0 0 1 1.099.092 10 10 0 1 0-4.777-4.719',
        key: '1sd12s',
      },
    ],
    ['path', { d: 'M12 8v4', key: '1got3b' }],
    ['path', { d: 'M12 16h.01', key: '1drbdi' }],
  ],
  'message-circle-heart': [
    [
      'path',
      {
        d: 'M2.992 16.342a2 2 0 0 1 .094 1.167l-1.065 3.29a1 1 0 0 0 1.236 1.168l3.413-.998a2 2 0 0 1 1.099.092 10 10 0 1 0-4.777-4.719',
        key: '1sd12s',
      },
    ],
    [
      'path',
      {
        d: 'M7.828 13.07A3 3 0 0 1 12 8.764a3 3 0 0 1 5.004 2.224 3 3 0 0 1-.832 2.083l-3.447 3.62a1 1 0 0 1-1.45-.001z',
        key: 'hoo97p',
      },
    ],
  ],
  'message-circle-more': [
    [
      'path',
      {
        d: 'M2.992 16.342a2 2 0 0 1 .094 1.167l-1.065 3.29a1 1 0 0 0 1.236 1.168l3.413-.998a2 2 0 0 1 1.099.092 10 10 0 1 0-4.777-4.719',
        key: '1sd12s',
      },
    ],
    ['path', { d: 'M8 12h.01', key: 'czm47f' }],
    ['path', { d: 'M12 12h.01', key: '1mp3jc' }],
    ['path', { d: 'M16 12h.01', key: '1l6xoz' }],
  ],
  'message-circle-off': [
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
    [
      'path',
      {
        d: 'M4.93 4.929a10 10 0 0 0-1.938 11.412 2 2 0 0 1 .094 1.167l-1.065 3.29a1 1 0 0 0 1.236 1.168l3.413-.998a2 2 0 0 1 1.099.092 10 10 0 0 0 11.302-1.989',
        key: '7il5tn',
      },
    ],
    ['path', { d: 'M8.35 2.69A10 10 0 0 1 21.3 15.65', key: '1pfsoa' }],
  ],
  'message-circle-plus': [
    [
      'path',
      {
        d: 'M2.992 16.342a2 2 0 0 1 .094 1.167l-1.065 3.29a1 1 0 0 0 1.236 1.168l3.413-.998a2 2 0 0 1 1.099.092 10 10 0 1 0-4.777-4.719',
        key: '1sd12s',
      },
    ],
    ['path', { d: 'M8 12h8', key: '1wcyev' }],
    ['path', { d: 'M12 8v8', key: 'napkw2' }],
  ],
  'message-circle-question-mark': [
    [
      'path',
      {
        d: 'M2.992 16.342a2 2 0 0 1 .094 1.167l-1.065 3.29a1 1 0 0 0 1.236 1.168l3.413-.998a2 2 0 0 1 1.099.092 10 10 0 1 0-4.777-4.719',
        key: '1sd12s',
      },
    ],
    ['path', { d: 'M9 9.5a3 2.5 0 0 1 6 0c0 2-2 2-3 3.5', key: '1k8m61' }],
    ['path', { d: 'M12 17h.01', key: 'p32p05' }],
  ],
  'message-circle-reply': [
    [
      'path',
      {
        d: 'M2.992 16.342a2 2 0 0 1 .094 1.167l-1.065 3.29a1 1 0 0 0 1.236 1.168l3.413-.998a2 2 0 0 1 1.099.092 10 10 0 1 0-4.777-4.719',
        key: '1sd12s',
      },
    ],
    ['path', { d: 'M8 12h6a2 2 0 0 1 2 2v1', key: 'z5t86d' }],
    ['path', { d: 'm11 15-3-3 3-3', key: '1p5u0g' }],
  ],
  'message-circle-text': [
    [
      'path',
      {
        d: 'M3.086 17.509a2 2 0 0 0-.094-1.167 10 10 0 1 1 4.777 4.719 2 2 0 0 0-1.099-.092l-3.413.998a1 1 0 0 1-1.236-1.168z',
        key: '1u7re5',
      },
    ],
    ['path', { d: 'M8 12h9', key: 'mjdx3x' }],
    ['path', { d: 'M8 16h5', key: 'cy6sb9' }],
    ['path', { d: 'M8 8h7', key: 'ej08g8' }],
  ],
  'message-circle-x': [
    [
      'path',
      {
        d: 'M2.992 16.342a2 2 0 0 1 .094 1.167l-1.065 3.29a1 1 0 0 0 1.236 1.168l3.413-.998a2 2 0 0 1 1.099.092 10 10 0 1 0-4.777-4.719',
        key: '1sd12s',
      },
    ],
    ['path', { d: 'm15 9-6 6', key: '1uzhvr' }],
    ['path', { d: 'm9 9 6 6', key: 'z0biqf' }],
  ],
  'message-circle': [
    [
      'path',
      {
        d: 'M2.992 16.342a2 2 0 0 1 .094 1.167l-1.065 3.29a1 1 0 0 0 1.236 1.168l3.413-.998a2 2 0 0 1 1.099.092 10 10 0 1 0-4.777-4.719',
        key: '1sd12s',
      },
    ],
  ],
  'message-square-check': [
    [
      'path',
      {
        d: 'M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.7.7 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z',
        key: 'm0kn7k',
      },
    ],
    ['path', { d: 'm9 11 2 2 4-4', key: 'kz4plv' }],
  ],
  'message-square-code': [
    [
      'path',
      {
        d: 'M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z',
        key: '18887p',
      },
    ],
    ['path', { d: 'm10 8-3 3 3 3', key: 'fp6dz7' }],
    ['path', { d: 'm14 14 3-3-3-3', key: '1yrceu' }],
  ],
  'message-square-dashed': [
    ['path', { d: 'M14 3h2', key: '1d12a5' }],
    ['path', { d: 'M16 19h-2', key: '1agirb' }],
    ['path', { d: 'M2 12v-2', key: '1ey295' }],
    ['path', { d: 'M2 16v5.286a.71.71 0 0 0 1.212.502l1.149-1.149', key: '120k8q' }],
    ['path', { d: 'M20 19a2 2 0 0 0 2-2v-1', key: 'ior8tn' }],
    ['path', { d: 'M22 10v2', key: 'rmlecy' }],
    ['path', { d: 'M22 6V5a2 2 0 0 0-2-2', key: 'sp3k6r' }],
    ['path', { d: 'M4 3a2 2 0 0 0-2 2v1', key: '11zt7s' }],
    ['path', { d: 'M8 19h2', key: 'jnunrx' }],
    ['path', { d: 'M8 3h2', key: 'ysbsee' }],
  ],
  'message-square-diff': [
    [
      'path',
      {
        d: 'M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z',
        key: '18887p',
      },
    ],
    ['path', { d: 'M10 15h4', key: '192ueg' }],
    ['path', { d: 'M10 9h4', key: 'u4k05v' }],
    ['path', { d: 'M12 7v4', key: 'xawao1' }],
  ],
  'message-square-dot': [
    [
      'path',
      {
        d: 'M12.7 3H4a2 2 0 0 0-2 2v16.286a.71.71 0 0 0 1.212.502l2.202-2.202A2 2 0 0 1 6.828 19H20a2 2 0 0 0 2-2v-4.7',
        key: 'wjb7ig',
      },
    ],
    ['circle', { cx: '19', cy: '6', r: '3', key: '108a5v' }],
  ],
  'message-square-exclamation-point': [
    [
      'path',
      {
        d: 'M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z',
        key: '18887p',
      },
    ],
    ['path', { d: 'M12 15h.01', key: 'q59x07' }],
    ['path', { d: 'M12 7v4', key: 'xawao1' }],
  ],
  'message-square-heart': [
    [
      'path',
      {
        d: 'M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z',
        key: '18887p',
      },
    ],
    [
      'path',
      {
        d: 'M7.5 9.5c0 .687.265 1.383.697 1.844l3.009 3.264a1.14 1.14 0 0 0 .407.314 1 1 0 0 0 .783-.004 1.14 1.14 0 0 0 .398-.31l3.008-3.264A2.77 2.77 0 0 0 16.5 9.5 2.5 2.5 0 0 0 12 8a2.5 2.5 0 0 0-4.5 1.5',
        key: '1faxuh',
      },
    ],
  ],
  'message-square-lock': [
    [
      'path',
      {
        d: 'M22 8.5V5a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v16.286a.71.71 0 0 0 1.212.502l2.202-2.202A2 2 0 0 1 6.828 19H10',
        key: 'fu6chl',
      },
    ],
    ['path', { d: 'M20 15v-2a2 2 0 0 0-4 0v2', key: 'vl8a78' }],
    ['rect', { x: '14', y: '15', width: '8', height: '5', rx: '1', key: '37aafw' }],
  ],
  'message-square-more': [
    [
      'path',
      {
        d: 'M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z',
        key: '18887p',
      },
    ],
    ['path', { d: 'M12 11h.01', key: 'z322tv' }],
    ['path', { d: 'M16 11h.01', key: 'xkw8gn' }],
    ['path', { d: 'M8 11h.01', key: '1dfujw' }],
  ],
  'message-square-off': [
    [
      'path',
      { d: 'M19 19H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.7.7 0 0 1 2 21.286V5a2 2 0 0 1 1.184-1.826', key: '1wyg69' },
    ],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
    ['path', { d: 'M8.656 3H20a2 2 0 0 1 2 2v11.344', key: 'mhl4k6' }],
  ],
  'message-square-plus': [
    [
      'path',
      {
        d: 'M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z',
        key: '18887p',
      },
    ],
    ['path', { d: 'M12 8v6', key: '1ib9pf' }],
    ['path', { d: 'M9 11h6', key: '1fldmi' }],
  ],
  'message-square-quote': [
    ['path', { d: 'M14 14a2 2 0 0 0 2-2V8h-2', key: '1r06pg' }],
    [
      'path',
      {
        d: 'M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z',
        key: '18887p',
      },
    ],
    ['path', { d: 'M8 14a2 2 0 0 0 2-2V8H8', key: '1jzu5j' }],
  ],
  'message-square-reply': [
    [
      'path',
      {
        d: 'M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.7.7 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z',
        key: 'm0kn7k',
      },
    ],
    ['path', { d: 'M16 14v-1a2 2 0 0 0-2-2H8', key: '15mecx' }],
    ['path', { d: 'm11 8-3 3 3 3', key: 'fe5p36' }],
  ],
  'message-square-share': [
    [
      'path',
      {
        d: 'M12 3H4a2 2 0 0 0-2 2v16.286a.71.71 0 0 0 1.212.502l2.202-2.202A2 2 0 0 1 6.828 19H20a2 2 0 0 0 2-2v-4',
        key: '11da1y',
      },
    ],
    ['path', { d: 'M16 3h6v6', key: '1bx56c' }],
    ['path', { d: 'm16 9 6-6', key: 'm4dnic' }],
  ],
  'message-square-text': [
    [
      'path',
      {
        d: 'M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z',
        key: '18887p',
      },
    ],
    ['path', { d: 'M7 11h10', key: '1twpyw' }],
    ['path', { d: 'M7 15h6', key: 'd9of3u' }],
    ['path', { d: 'M7 7h8', key: 'af5zfr' }],
  ],
  'message-square-x': [
    [
      'path',
      {
        d: 'M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z',
        key: '18887p',
      },
    ],
    ['path', { d: 'm14.5 8.5-5 5', key: '19tnj2' }],
    ['path', { d: 'm9.5 8.5 5 5', key: '1oa8ql' }],
  ],
  'message-square': [
    [
      'path',
      {
        d: 'M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z',
        key: '18887p',
      },
    ],
  ],
  'messages-circle': [
    [
      'path',
      {
        d: 'M19.95 10.05a7 7 0 0 1 1.412 7.872 1 1 0 0 0-.058.787l.675 2.089a1 1 0 0 1-1.236 1.168l-2.155-.631a1 1 0 0 0-.745.06 7 7 0 0 1-7.793-1.445',
        key: '1r8cot',
      },
    ],
    [
      'path',
      {
        d: 'M2.696 12.708a1 1 0 0 0-.058-.785 7 7 0 1 1 3.518 3.473 1 1 0 0 0-.744-.061l-2.155.63a1 1 0 0 1-1.236-1.167z',
        key: 'gx41xs',
      },
    ],
  ],
  'messages-square': [
    [
      'path',
      {
        d: 'M16 10a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 14.286V4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z',
        key: '1n2ejm',
      },
    ],
    [
      'path',
      {
        d: 'M20 9a2 2 0 0 1 2 2v10.286a.71.71 0 0 1-1.212.502l-2.202-2.202A2 2 0 0 0 17.172 19H10a2 2 0 0 1-2-2v-1',
        key: '1qfcsi',
      },
    ],
  ],
  metronome: [
    ['path', { d: 'M12 11.4V9.1', key: 'audfby' }],
    ['path', { d: 'm12 17 6.59-6.59', key: 'c0sb7j' }],
    [
      'path',
      {
        d: 'm15.05 5.7-.218-.691a3 3 0 0 0-5.663 0L4.418 19.695A1 1 0 0 0 5.37 21h13.253a1 1 0 0 0 .951-1.31L18.45 16.2',
        key: '1pkfrk',
      },
    ],
    ['circle', { cx: '20', cy: '9', r: '2', key: '1udoqf' }],
  ],
  'mic-audio-lines': [
    ['path', { d: 'M10 3v2.341', key: 'd00509' }],
    ['path', { d: 'M12 17v4', key: '1riwvh' }],
    ['path', { d: 'M14 5v.341', key: '72nt6x' }],
    ['path', { d: 'M18 5v13', key: '123xd1' }],
    ['path', { d: 'M2 10v3', key: '1fnikh' }],
    ['path', { d: 'M22 10v3', key: '154ddg' }],
    ['path', { d: 'M6 6v11', key: '11sgs0' }],
    ['path', { d: 'M9 21h6', key: '1udhl7' }],
    ['rect', { width: '4', height: '8', x: '10', y: '9', rx: '2', key: '1d9qhd' }],
  ],
  'mic-off': [
    ['path', { d: 'M12 19v3', key: 'npa21l' }],
    ['path', { d: 'M15 9.34V5a3 3 0 0 0-5.68-1.33', key: '1gzdoj' }],
    ['path', { d: 'M16.95 16.95A7 7 0 0 1 5 12v-2', key: 'cqa7eg' }],
    ['path', { d: 'M18.89 13.23A7 7 0 0 0 19 12v-2', key: '16hl24' }],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
    ['path', { d: 'M9 9v3a3 3 0 0 0 5.12 2.12', key: 'r2i35w' }],
  ],
  'mic-signal': [
    ['path', { d: 'M12 17v4', key: '1riwvh' }],
    ['path', { d: 'M18 11a6 6 0 0 0-3-5.197', key: 'o0q794' }],
    ['path', { d: 'M2 11a10 10 0 0 1 5-8.662', key: '1a4ga5' }],
    ['path', { d: 'M22 11a10 10 0 0 0-5-8.662', key: '177g2s' }],
    ['path', { d: 'M6 11a6 6 0 0 1 3-5.197', key: '1cjbv3' }],
    ['path', { d: 'M9 21h6', key: '1udhl7' }],
    ['rect', { x: '10', y: '9', width: '4', height: '8', rx: '2', key: '1l8p2f' }],
  ],
  'mic-vocal': [
    ['path', { d: 'm11 7.601-5.994 8.19a1 1 0 0 0 .1 1.298l.817.818a1 1 0 0 0 1.314.087L15.09 12', key: '80a601' }],
    [
      'path',
      { d: 'M16.5 21.174C15.5 20.5 14.372 20 13 20c-2.058 0-3.928 2.356-6 2s-2.775-3.369-1.5-4.5', key: '1oao5f' },
    ],
    ['circle', { cx: '16', cy: '7', r: '5', key: 'd08jfb' }],
  ],
  mic: [
    ['path', { d: 'M12 19v3', key: 'npa21l' }],
    ['path', { d: 'M19 10v2a7 7 0 0 1-14 0v-2', key: '1vc78b' }],
    ['rect', { x: '9', y: '2', width: '6', height: '13', rx: '3', key: 's6n7sd' }],
  ],
  microchip: [
    ['path', { d: 'M10 12h4', key: 'a56b0p' }],
    ['path', { d: 'M10 17h4', key: 'pvmtpo' }],
    ['path', { d: 'M10 7h4', key: '1vgcok' }],
    ['path', { d: 'M18 12h2', key: 'quuxs7' }],
    ['path', { d: 'M18 18h2', key: '4scel' }],
    ['path', { d: 'M18 6h2', key: '1ptzki' }],
    ['path', { d: 'M4 12h2', key: '1ltxp0' }],
    ['path', { d: 'M4 18h2', key: '1xrofg' }],
    ['path', { d: 'M4 6h2', key: '1cx33n' }],
    ['rect', { x: '6', y: '2', width: '12', height: '20', rx: '2', key: '749fme' }],
  ],
  microscope: [
    ['path', { d: 'M6 18h8', key: '1borvv' }],
    ['path', { d: 'M3 22h18', key: '8prr45' }],
    ['path', { d: 'M14 22a7 7 0 1 0 0-14h-1', key: '1jwaiy' }],
    ['path', { d: 'M9 14h2', key: '197e7h' }],
    ['path', { d: 'M9 12a2 2 0 0 1-2-2V6h6v4a2 2 0 0 1-2 2Z', key: '1bmzmy' }],
    ['path', { d: 'M12 6V3a1 1 0 0 0-1-1H9a1 1 0 0 0-1 1v3', key: '1drr47' }],
  ],
  microwave: [
    ['rect', { width: '20', height: '15', x: '2', y: '4', rx: '2', key: '2no95f' }],
    ['rect', { width: '8', height: '7', x: '6', y: '8', rx: '1', key: 'zh9wx' }],
    ['path', { d: 'M18 8v7', key: 'o5zi4n' }],
    ['path', { d: 'M6 19v2', key: '1loha6' }],
    ['path', { d: 'M18 19v2', key: '1dawf0' }],
  ],
  'midi-port': [
    ['path', { d: 'M12 18h.01', key: 'mhygvu' }],
    ['path', { d: 'M15 2.458V5a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1V2.458', key: 'kqv1i2' }],
    ['path', { d: 'M16 16h.01', key: '1f9h7w' }],
    ['path', { d: 'M18 12h.01', key: 'yjnet6' }],
    ['path', { d: 'M6 12h.01', key: 'c2rlol' }],
    ['path', { d: 'M8 16h.01', key: '18s6g9' }],
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
  ],
  milestone: [
    ['path', { d: 'M12 13v8', key: '1l5pq0' }],
    ['path', { d: 'M12 3v3', key: '1n5kay' }],
    [
      'path',
      {
        d: 'M18.172 6a2 2 0 0 1 1.414.586l2.06 2.06a1.207 1.207 0 0 1 0 1.708l-2.06 2.06a2 2 0 0 1-1.414.586H4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1z',
        key: '8gz4t4',
      },
    ],
  ],
  'milk-off': [
    ['path', { d: 'M8 2h8', key: '1ssgc1' }],
    [
      'path',
      {
        d: 'M9 2v1.343M15 2v2.789a4 4 0 0 0 .672 2.219l.656.984a4 4 0 0 1 .672 2.22v1.131M7.8 7.8l-.128.192A4 4 0 0 0 7 10.212V20a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2v-3',
        key: 'y0ejgx',
      },
    ],
    ['path', { d: 'M7 15a6.47 6.47 0 0 1 5 0 6.47 6.47 0 0 0 3.435.435', key: 'xaz782' }],
    ['line', { x1: '2', x2: '22', y1: '2', y2: '22', key: 'a6p6uj' }],
  ],
  milk: [
    ['path', { d: 'M8 2h8', key: '1ssgc1' }],
    [
      'path',
      {
        d: 'M9 2v2.789a4 4 0 0 1-.672 2.219l-.656.984A4 4 0 0 0 7 10.212V20a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2v-9.789a4 4 0 0 0-.672-2.219l-.656-.984A4 4 0 0 1 15 4.788V2',
        key: 'qtp12x',
      },
    ],
    ['path', { d: 'M7 15a6.47 6.47 0 0 1 5 0 6.47 6.47 0 0 0 5 0', key: 'yjz344' }],
  ],
  'minimize-2': [
    ['path', { d: 'm14 10 7-7', key: 'oa77jy' }],
    ['path', { d: 'M20 10h-6V4', key: 'mjg0md' }],
    ['path', { d: 'm3 21 7-7', key: 'tjx5ai' }],
    ['path', { d: 'M4 14h6v6', key: 'rmj7iw' }],
  ],
  minimize: [
    ['path', { d: 'M8 3v3a2 2 0 0 1-2 2H3', key: 'hohbtr' }],
    ['path', { d: 'M21 8h-3a2 2 0 0 1-2-2V3', key: '5jw1f3' }],
    ['path', { d: 'M3 16h3a2 2 0 0 1 2 2v3', key: '198tvr' }],
    ['path', { d: 'M16 21v-3a2 2 0 0 1 2-2h3', key: 'ph8mxp' }],
  ],
  minus: [['path', { d: 'M5 12h14', key: '1ays0h' }]],
  'mirror-rectangular': [
    ['path', { d: 'M11 6 8 9', key: '7zt14w' }],
    ['path', { d: 'm16 7-8 8', key: 'tkgtvu' }],
    ['rect', { x: '4', y: '2', width: '16', height: '20', rx: '2', key: '1uxh74' }],
  ],
  'mirror-round': [
    ['path', { d: 'M10 6.6 8.6 8', key: 'itrr7k' }],
    ['path', { d: 'M12 18v4', key: 'jadmvz' }],
    ['path', { d: 'M15 7.5 9.5 13', key: '1vyrsv' }],
    ['path', { d: 'M7 22h10', key: '10w4w3' }],
    ['circle', { cx: '12', cy: '10', r: '8', key: '1gshiw' }],
  ],
  'monitor-activity': [
    ['path', { d: 'M12 17v4', key: '1riwvh' }],
    [
      'path',
      {
        d: 'M18 10h-2.315a1 1 0 0 0-.932.64l-.787 2.034a.5.5 0 0 1-.932 0l-2.068-5.348a.5.5 0 0 0-.932 0l-.787 2.035a1 1 0 0 1-.932.639H6',
        key: 'lkomre',
      },
    ],
    ['path', { d: 'M8 21h8', key: '1ev6f3' }],
    ['rect', { x: '2', y: '3', width: '20', height: '14', rx: '2', key: 'x3v2xh' }],
  ],
  'monitor-check': [
    ['path', { d: 'm9 10 2 2 4-4', key: '1gnqz4' }],
    ['rect', { width: '20', height: '14', x: '2', y: '3', rx: '2', key: '48i651' }],
    ['path', { d: 'M12 17v4', key: '1riwvh' }],
    ['path', { d: 'M8 21h8', key: '1ev6f3' }],
  ],
  'monitor-cloud': [
    ['path', { d: 'M11 13a3 3 0 1 1 2.83-4H14a2 2 0 0 1 0 4z', key: '1da4q6' }],
    ['path', { d: 'M12 17v4', key: '1riwvh' }],
    ['path', { d: 'M8 21h8', key: '1ev6f3' }],
    ['rect', { x: '2', y: '3', width: '20', height: '14', rx: '2', key: 'x3v2xh' }],
  ],
  'monitor-cog': [
    ['path', { d: 'M12 17v4', key: '1riwvh' }],
    ['path', { d: 'm14.305 7.53.923-.382', key: '1mlnsw' }],
    ['path', { d: 'm15.228 4.852-.923-.383', key: '82mpwg' }],
    ['path', { d: 'm16.852 3.228-.383-.924', key: 'ln4sir' }],
    ['path', { d: 'm16.852 8.772-.383.923', key: '1dejw0' }],
    ['path', { d: 'm19.148 3.228.383-.924', key: '192kgf' }],
    ['path', { d: 'm19.53 9.696-.382-.924', key: 'fiavlr' }],
    ['path', { d: 'm20.772 4.852.924-.383', key: '1j8mgp' }],
    ['path', { d: 'm20.772 7.148.924.383', key: 'zix9be' }],
    ['path', { d: 'M22 13v2a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7', key: '1tnzv8' }],
    ['path', { d: 'M8 21h8', key: '1ev6f3' }],
    ['circle', { cx: '18', cy: '6', r: '3', key: '1h7g24' }],
  ],
  'monitor-dot': [
    ['path', { d: 'M12 17v4', key: '1riwvh' }],
    ['path', { d: 'M22 12.307V15a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h8.693', key: '1dx6ho' }],
    ['path', { d: 'M8 21h8', key: '1ev6f3' }],
    ['circle', { cx: '19', cy: '6', r: '3', key: '108a5v' }],
  ],
  'monitor-down': [
    ['path', { d: 'M12 13V7', key: 'h0r20n' }],
    ['path', { d: 'm15 10-3 3-3-3', key: 'lzhmyn' }],
    ['rect', { width: '20', height: '14', x: '2', y: '3', rx: '2', key: '48i651' }],
    ['path', { d: 'M12 17v4', key: '1riwvh' }],
    ['path', { d: 'M8 21h8', key: '1ev6f3' }],
  ],
  'monitor-off': [
    ['path', { d: 'M12 17v4', key: '1riwvh' }],
    ['path', { d: 'M17 17H4a2 2 0 0 1-2-2V5a2 2 0 0 1 1.184-1.826', key: 'cv7jms' }],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
    ['path', { d: 'M8 21h8', key: '1ev6f3' }],
    ['path', { d: 'M8.656 3H20a2 2 0 0 1 2 2v10a2 2 0 0 1-.293 1.042', key: 'z8ni2w' }],
  ],
  'monitor-pause': [
    ['path', { d: 'M10 13V7', key: '1u13u9' }],
    ['path', { d: 'M14 13V7', key: '1vj9om' }],
    ['rect', { width: '20', height: '14', x: '2', y: '3', rx: '2', key: '48i651' }],
    ['path', { d: 'M12 17v4', key: '1riwvh' }],
    ['path', { d: 'M8 21h8', key: '1ev6f3' }],
  ],
  'monitor-pc': [
    ['path', { d: 'M10 15H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h6', key: '1wvcrg' }],
    ['path', { d: 'M10 19H5', key: '9av7mr' }],
    ['path', { d: 'M14 11h8', key: '1cakcr' }],
    ['path', { d: 'M14 7h8', key: '1azo9j' }],
    ['path', { d: 'M18 17h.01', key: 'xmkgv' }],
    ['path', { d: 'M9 19v-4', key: 'fgy2jt' }],
    ['rect', { x: '14', y: '3', width: '8', height: '18', rx: '1', key: '1ewuvr' }],
  ],
  'monitor-play': [
    [
      'path',
      {
        d: 'M15.033 9.44a.647.647 0 0 1 0 1.12l-4.065 2.352a.645.645 0 0 1-.968-.56V7.648a.645.645 0 0 1 .967-.56z',
        key: 'vbtd3f',
      },
    ],
    ['path', { d: 'M12 17v4', key: '1riwvh' }],
    ['path', { d: 'M8 21h8', key: '1ev6f3' }],
    ['rect', { x: '2', y: '3', width: '20', height: '14', rx: '2', key: 'x3v2xh' }],
  ],
  'monitor-smartphone': [
    ['path', { d: 'M10 14v4', key: '1v8uk5' }],
    ['path', { d: 'M18 5a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h7', key: '1k4kve' }],
    ['path', { d: 'M7 18h4', key: '1wj8o8' }],
    ['rect', { x: '15', y: '9', width: '7', height: '12', rx: '2', key: 'ta5biy' }],
  ],
  'monitor-speaker': [
    ['path', { d: 'M5.5 20H8', key: '1k40s5' }],
    ['path', { d: 'M17 9h.01', key: '1j24nn' }],
    ['rect', { width: '10', height: '16', x: '12', y: '4', rx: '2', key: 'ixliua' }],
    ['path', { d: 'M8 6H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h4', key: '1mp6e1' }],
    ['circle', { cx: '17', cy: '15', r: '1', key: 'tqvash' }],
  ],
  'monitor-stop': [
    ['path', { d: 'M12 17v4', key: '1riwvh' }],
    ['path', { d: 'M8 21h8', key: '1ev6f3' }],
    ['rect', { x: '2', y: '3', width: '20', height: '14', rx: '2', key: 'x3v2xh' }],
    ['rect', { x: '9', y: '7', width: '6', height: '6', rx: '1', key: '5m2oou' }],
  ],
  'monitor-up': [
    ['path', { d: 'm9 10 3-3 3 3', key: '11gsxs' }],
    ['path', { d: 'M12 13V7', key: 'h0r20n' }],
    ['rect', { width: '20', height: '14', x: '2', y: '3', rx: '2', key: '48i651' }],
    ['path', { d: 'M12 17v4', key: '1riwvh' }],
    ['path', { d: 'M8 21h8', key: '1ev6f3' }],
  ],
  'monitor-x': [
    ['path', { d: 'm14.5 12.5-5-5', key: '1jahn5' }],
    ['path', { d: 'm9.5 12.5 5-5', key: '1k2t7b' }],
    ['rect', { width: '20', height: '14', x: '2', y: '3', rx: '2', key: '48i651' }],
    ['path', { d: 'M12 17v4', key: '1riwvh' }],
    ['path', { d: 'M8 21h8', key: '1ev6f3' }],
  ],
  monitor: [
    ['rect', { width: '20', height: '14', x: '2', y: '3', rx: '2', key: '48i651' }],
    ['line', { x1: '8', x2: '16', y1: '21', y2: '21', key: '1svkeh' }],
    ['line', { x1: '12', x2: '12', y1: '17', y2: '21', key: 'vw1qmm' }],
  ],
  'moon-star': [
    ['path', { d: 'M18 5h4', key: '1lhgn2' }],
    ['path', { d: 'M20 3v4', key: '1olli1' }],
    [
      'path',
      {
        d: 'M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401',
        key: 'kfwtm',
      },
    ],
  ],
  moon: [
    [
      'path',
      {
        d: 'M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401',
        key: 'kfwtm',
      },
    ],
  ],
  'mop-sparkles': [
    ['path', { d: 'M10 22a3 3 0 0 1-3-3', key: 'qnjmp2' }],
    ['path', { d: 'M10 22c2.761 0 5-1.79 5-4-4.42 0-4.08-5-8.5-5a4.501 4.501 0 0 0 0 9z', key: '1uu9tx' }],
    ['path', { d: 'M10 3H8', key: 'mzdi2d' }],
    ['path', { d: 'M12.5 11.5 22 2', key: '1r4cui' }],
    ['path', { d: 'M20 13v4', key: '1ugfop' }],
    ['path', { d: 'M22 15h-4', key: '1es58f' }],
    ['path', { d: 'M4 5v4', key: '13jjxc' }],
    ['path', { d: 'M6 7H2', key: '8zbtv0' }],
    [
      'path',
      {
        d: 'm6.98 13.02 2.665-2.664a1.21 1.21 0 0 1 1.71 0l2.29 2.288a1.21 1.21 0 0 1 0 1.712l-2.088 2.087',
        key: '168hv7',
      },
    ],
    ['path', { d: 'M9 2v2', key: '165o2o' }],
  ],
  mop: [
    ['path', { d: 'M10 22c2.761 0 5-1.79 5-4-4.42 0-4.08-5-8.5-5a1 1 0 1 0 0 9za3 3 0 0 1-3-3', key: 'o7mowf' }],
    ['path', { d: 'M12.5 11.5 22 2', key: '1r4cui' }],
    [
      'path',
      {
        d: 'm6.98 13.02 2.665-2.664a1.21 1.21 0 0 1 1.71 0l2.29 2.288a1.21 1.21 0 0 1 0 1.712l-2.088 2.087',
        key: '168hv7',
      },
    ],
  ],
  moped: [
    ['path', { d: 'm18.16 14.12-2.927-8.447A1 1 0 0 0 14.288 5H13', key: 's51bqh' }],
    ['path', { d: 'M19 10a7 7 0 0 0-6.928 6', key: '1xv1vi' }],
    ['path', { d: 'M2 10h5.5a3 3 0 0 1 2.747 1.795l1.669 3.803A1 1 0 0 1 11.01 17H8', key: '1gdk72' }],
    ['circle', { cx: '19', cy: '17', r: '3', key: '1otbdv' }],
    ['circle', { cx: '5', cy: '17', r: '3', key: '1d8p0c' }],
  ],
  mosque: [
    ['path', { d: 'M12.268 2a2 2 0 0 0 3.465 2', key: 'icef7h' }],
    ['path', { d: 'M14 5v3', key: '122jim' }],
    ['path', { d: 'M16 22v-3a2 2 0 0 0-4 0v3', key: '1erco5' }],
    [
      'path',
      {
        d: 'M21 13c-.662-1.497-1.666-2.753-2.9-3.63C16.825 8.47 15.422 8 14 8s-2.826.47-4.1 1.37C8.668 10.248 7.663 11.504 7 13z',
        key: 'ck3r5y',
      },
    ],
    ['path', { d: 'M3 9h4', key: 'rnfnj5' }],
    ['path', { d: 'M7 22V6a5 5 0 0 0-2-4 5 5 0 0 0-2 4v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7', key: '1psr56' }],
  ],
  motorbike: [
    ['path', { d: 'm18 14-1-3', key: 'bdajw9' }],
    ['path', { d: 'm3 9 6 2a2 2 0 0 1 2-2h2a2 2 0 0 1 1.99 1.81', key: 'f5fotj' }],
    ['path', { d: 'M8 17h3a1 1 0 0 0 1-1 6 6 0 0 1 6-6 1 1 0 0 0 1-1v-.75A5 5 0 0 0 17 5', key: '3i90e2' }],
    ['circle', { cx: '19', cy: '17', r: '3', key: '1otbdv' }],
    ['circle', { cx: '5', cy: '17', r: '3', key: '1d8p0c' }],
  ],
  'mound-shovel': [
    [
      'path',
      { d: 'm16 16 1.553-3.106a1 1 0 0 0-.447-1.341l-2.212-1.106a1 1 0 0 0-1.341.447l-1.193 2.387', key: 'et38xp' },
    ],
    ['path', { d: 'm20 3-4 8', key: '1744e0' }],
    [
      'path',
      {
        d: 'M21 21a1 1 0 0 0 .599-1.801c-1.333-.998-.992-4.21-3.599-4.199-1.271.006-1.5 1-2 1-2.5 0-3.209-4-6.5-4-5.106 0-4 5.107-7.059 7.17A1 1 0 0 0 3 21z',
        key: '8y48ft',
      },
    ],
    ['path', { d: 'm22 4-4-2', key: '5v798l' }],
  ],
  'mountain-snow': [
    ['path', { d: 'm8 3 4 8 5-5 5 15H2z', key: '11dvnv' }],
    ['path', { d: 'M4.14 15.08q3.93-2.355 7.86.42c2.74 1.94 5.49 2 8.23.19', key: '16syrm' }],
  ],
  mountain: [['path', { d: 'm8 3 4 8 5-5 5 15H2z', key: '11dvnv' }]],
  'mouse-left': [
    ['path', { d: 'M12 7.318V10', key: '17s7lh' }],
    ['path', { d: 'M5 10v5a7 7 0 0 0 14 0V9c0-3.527-2.608-6.515-6-7', key: 'imk5ea' }],
    ['circle', { cx: '7', cy: '4', r: '2', key: 'ra7k3' }],
  ],
  'mouse-off': [
    ['path', { d: 'M12 6v.343', key: '1gyhex' }],
    ['path', { d: 'M18.218 18.218A7 7 0 0 1 5 15V9a7 7 0 0 1 .782-3.218', key: 'ukzz01' }],
    ['path', { d: 'M19 13.343V9A7 7 0 0 0 8.56 2.902', key: '104jy9' }],
    ['path', { d: 'M22 22 2 2', key: '1r8tn9' }],
  ],
  'mouse-pointer-2-off': [
    ['path', { d: 'M12.1 6.25 4.38 3.07a1 1 0 0 0-1.3 1.31l3.17 7.71', key: '1talon' }],
    ['path', { d: 'M22 2 2 22', key: 'y4kqgn' }],
    [
      'path',
      {
        d: 'm7.9 16.1 2.17 5.28a1 1 0 0 0 1.87-.04l2.03-5.58a3 3 0 0 1 1.8-1.8l5.71-2.08a1 1 0 0 0-.1-1.8L16.1 7.9',
        key: 'elhpwi',
      },
    ],
  ],
  'mouse-pointer-2': [
    [
      'path',
      {
        d: 'M13.97 15.76a3 3 0 0 1 1.8-1.8l5.71-2.08a1 1 0 0 0-.1-1.8l-17-7a1 1 0 0 0-1.3 1.3l7 17a1 1 0 0 0 1.86-.04z',
        key: 'ptkub',
      },
    ],
  ],
  'mouse-pointer-ban': [
    [
      'path',
      {
        d: 'M2.034 2.681a.498.498 0 0 1 .647-.647l9 3.5a.5.5 0 0 1-.033.944L8.204 7.545a1 1 0 0 0-.66.66l-1.066 3.443a.5.5 0 0 1-.944.033z',
        key: '11pp1i',
      },
    ],
    ['circle', { cx: '16', cy: '16', r: '6', key: 'qoo3c4' }],
    ['path', { d: 'm11.8 11.8 8.4 8.4', key: 'oogvdj' }],
  ],
  'mouse-pointer-click': [
    ['path', { d: 'M14 4.1 12 6', key: 'ita8i4' }],
    ['path', { d: 'm5.1 8-2.9-.8', key: '1go3kf' }],
    ['path', { d: 'm6 12-1.9 2', key: 'mnht97' }],
    ['path', { d: 'M7.2 2.2 8 5.1', key: '1cfko1' }],
    [
      'path',
      {
        d: 'M9.037 9.69a.498.498 0 0 1 .653-.653l11 4.5a.5.5 0 0 1-.074.949l-4.349 1.041a1 1 0 0 0-.74.739l-1.04 4.35a.5.5 0 0 1-.95.074z',
        key: 's0h3yz',
      },
    ],
  ],
  'mouse-pointer': [
    [
      'path',
      {
        d: 'M12.79 14.52a3 3 0 0 1 1.73-1.73l4.98-1.92a1 1 0 0 0-.13-1.8l-15-6a1 1 0 0 0-1.3 1.3l6 15a1 1 0 0 0 1.86-.01z',
        key: 'qhf8d1',
      },
    ],
    ['path', { d: 'M13.47 13.47 21 21', key: 'runhp3' }],
  ],
  'mouse-right': [
    ['path', { d: 'M12 7.318V10', key: '17s7lh' }],
    ['path', { d: 'M19 10v5a7 7 0 0 1-14 0V9c0-3.527 2.608-6.515 6-7', key: '2es5nn' }],
    ['circle', { cx: '17', cy: '4', r: '2', key: 'y5j2s2' }],
  ],
  mouse: [
    ['rect', { x: '5', y: '2', width: '14', height: '20', rx: '7', key: '11ol66' }],
    ['path', { d: 'M12 6v4', key: '16clxf' }],
  ],
  'mouth-off': [
    [
      'path',
      {
        d: 'M13.074 7.417a2.6 2.6 0 0 1 2.989.099c1.829 1.36 3.053 2.076 5.479 3.644a1 1 0 0 1 .308 1.368 11.6 11.6 0 0 1-1.617 2.05',
        key: 'pqpljx',
      },
    ],
    ['path', { d: 'M2 12a50.5 50.5 0 0 0 10.99.99', key: '16pqey' }],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
    ['path', { d: 'M21 11a1 1 0 0 1 1 1 51 51 0 0 1-3.734.61', key: '1ccgrf' }],
    [
      'path',
      {
        d: 'M7.695 7.695c-1.7 1.247-2.92 1.967-5.238 3.464a1 1 0 0 0-.307 1.369 11.6 11.6 0 0 0 14.766 4.388',
        key: '1ciuzi',
      },
    ],
  ],
  mouth: [
    ['path', { d: 'M2 12a50.5 50.5 0 0 0 20 0 1 1 0 0 0-1-1', key: '7dq96d' }],
    [
      'path',
      {
        d: 'M2.457 11.159a1 1 0 0 0-.307 1.369 11.59 11.59 0 0 0 19.7 0 1 1 0 0 0-.308-1.368c-2.426-1.568-3.65-2.284-5.479-3.644a2.6 2.6 0 0 0-3.373.208 1 1 0 0 1-1.38 0 2.62 2.62 0 0 0-3.373-.208c-1.83 1.36-3.053 2.076-5.48 3.643',
        key: '14c14n',
      },
    ],
  ],
  'move-3d': [
    ['path', { d: 'M5 3v16h16', key: '1mqmf9' }],
    ['path', { d: 'm5 19 6-6', key: 'jh6hbb' }],
    ['path', { d: 'm2 6 3-3 3 3', key: 'tkyvxa' }],
    ['path', { d: 'm18 16 3 3-3 3', key: '1d4glt' }],
  ],
  'move-diagonal-2': [
    ['path', { d: 'M19 13v6h-6', key: '1hxl6d' }],
    ['path', { d: 'M5 11V5h6', key: '12e2xe' }],
    ['path', { d: 'm5 5 14 14', key: '11anup' }],
  ],
  'move-diagonal': [
    ['path', { d: 'M11 19H5v-6', key: '8awifj' }],
    ['path', { d: 'M13 5h6v6', key: '7voy1q' }],
    ['path', { d: 'M19 5 5 19', key: 'wwaj1z' }],
  ],
  'move-down-left': [
    ['path', { d: 'M11 19H5v-6', key: '8awifj' }],
    ['path', { d: 'M19 5 5 19', key: 'wwaj1z' }],
  ],
  'move-down-right': [
    ['path', { d: 'M19 13v6h-6', key: '1hxl6d' }],
    ['path', { d: 'm5 5 14 14', key: '11anup' }],
  ],
  'move-down': [
    ['path', { d: 'm8 18 4 4 4-4', key: 'bh5tu3' }],
    ['path', { d: 'M12 2v20', key: 't6zp3m' }],
  ],
  'move-horizontal': [
    ['path', { d: 'm18 8 4 4-4 4', key: '1ak13k' }],
    ['path', { d: 'M2 12h20', key: '9i4pu4' }],
    ['path', { d: 'm6 8-4 4 4 4', key: '15zrgr' }],
  ],
  'move-left': [
    ['path', { d: 'm6 8-4 4 4 4', key: '15zrgr' }],
    ['path', { d: 'M2 12h20', key: '9i4pu4' }],
  ],
  'move-right': [
    ['path', { d: 'm18 8 4 4-4 4', key: '1ak13k' }],
    ['path', { d: 'M2 12h20', key: '9i4pu4' }],
  ],
  'move-up-left': [
    ['path', { d: 'M5 11V5h6', key: '12e2xe' }],
    ['path', { d: 'm5 5 14 14', key: '11anup' }],
  ],
  'move-up-right': [
    ['path', { d: 'M13 5h6v6', key: '7voy1q' }],
    ['path', { d: 'M19 5 5 19', key: 'wwaj1z' }],
  ],
  'move-up': [
    ['path', { d: 'm8 6 4-4 4 4', key: 'ybng9g' }],
    ['path', { d: 'M12 2v20', key: 't6zp3m' }],
  ],
  'move-vertical': [
    ['path', { d: 'M12 2v20', key: 't6zp3m' }],
    ['path', { d: 'm8 18 4 4 4-4', key: 'bh5tu3' }],
    ['path', { d: 'm8 6 4-4 4 4', key: 'ybng9g' }],
  ],
  move: [
    ['path', { d: 'M12 2v20', key: 't6zp3m' }],
    ['path', { d: 'm15 19-3 3-3-3', key: '11eu04' }],
    ['path', { d: 'm19 9 3 3-3 3', key: '1mg7y2' }],
    ['path', { d: 'M2 12h20', key: '9i4pu4' }],
    ['path', { d: 'm5 9-3 3 3 3', key: 'j64kie' }],
    ['path', { d: 'm9 5 3-3 3 3', key: 'l8vdw6' }],
  ],
  'navigation-off': [
    ['path', { d: 'm11.9 6.25 7.72-3.18a1 1 0 0 1 1.3 1.31l-3.17 7.71', key: 'cvqe66' }],
    [
      'path',
      {
        d: 'm16.1 16.1-2.17 5.28a1 1 0 0 1-1.87-.04l-2.03-5.58a3 3 0 0 0-1.8-1.8l-5.71-2.08a1 1 0 0 1 .1-1.8L7.9 7.9',
        key: 'uz6mw3',
      },
    ],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
  ],
  'navigation-vertical-off': [
    ['path', { d: 'm10.26 4.6.81-1.98a1 1 0 0 1 1.86 0l3.25 7.9', key: 'ab8tr7' }],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
    [
      'path',
      {
        d: 'M20 19.97a1 1 0 0 1-1.43.93l-5.28-2.5a3 3 0 0 0-2.58 0l-5.28 2.5a1 1 0 0 1-1.36-1.28L8.61 8.61',
        key: '1s1vwh',
      },
    ],
  ],
  'navigation-vertical': [
    [
      'path',
      {
        d: 'M5.43 20.9a1 1 0 0 1-1.36-1.28l7-17a1 1 0 0 1 1.85 0l7 17a1 1 0 0 1-1.35 1.28l-5.28-2.5a3 3 0 0 0-2.58 0z',
        key: '12sk8s',
      },
    ],
  ],
  navigation: [
    [
      'path',
      {
        d: 'M10.03 15.76a3 3 0 0 0-1.8-1.8l-5.71-2.08a1 1 0 0 1 .1-1.8l17-7a1 1 0 0 1 1.3 1.3l-7 17a1 1 0 0 1-1.86-.04z',
        key: '16rpl6',
      },
    ],
  ],
  'nepali-rupee': [
    ['path', { d: 'm14 20-8-8h4c5.333 0 5.333-8 0-8', key: 'cvo5tb' }],
    ['path', { d: 'M14 8c4.078 0 5.038 4.678 2.88 6.88', key: '1t5u1p' }],
    ['path', { d: 'M6 4h12', key: '1x2ag7' }],
  ],
  network: [
    ['rect', { x: '16', y: '16', width: '6', height: '6', rx: '1', key: '4q2zg0' }],
    ['rect', { x: '2', y: '16', width: '6', height: '6', rx: '1', key: '8cvhb9' }],
    ['rect', { x: '9', y: '2', width: '6', height: '6', rx: '1', key: '1egb70' }],
    ['path', { d: 'M5 16v-3a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v3', key: '1jsf9p' }],
    ['path', { d: 'M12 12V8', key: '2874zd' }],
  ],
  newspaper: [
    ['path', { d: 'M15 18h-5', key: '95g1m2' }],
    ['path', { d: 'M18 14h-8', key: 'sponae' }],
    [
      'path',
      {
        d: 'M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-4 0v-9a2 2 0 0 1 2-2h2',
        key: '39pd36',
      },
    ],
    ['rect', { width: '8', height: '4', x: '10', y: '6', rx: '1', key: 'aywv1n' }],
  ],
  nfc: [
    ['path', { d: 'M6 8.32a7.43 7.43 0 0 1 0 7.36', key: '9iaqei' }],
    ['path', { d: 'M9.46 6.21a11.76 11.76 0 0 1 0 11.58', key: '1yha7l' }],
    ['path', { d: 'M12.91 4.1a15.91 15.91 0 0 1 .01 15.8', key: '4iu2gk' }],
    ['path', { d: 'M16.37 2a20.16 20.16 0 0 1 0 20', key: 'sap9u2' }],
  ],
  'nigerian-naira': [
    ['path', { d: 'M4 10h16', key: 'img6z1' }],
    ['path', { d: 'M4 14h16', key: '1w67wi' }],
    ['path', { d: 'M6 20V4.25a.25.25 0 0 1 .455-.143l11.09 15.786a.25.25 0 0 0 .455-.144V4', key: '1e6jw8' }],
  ],
  'non-binary': [
    ['path', { d: 'M12 2v10', key: 'mnfbl' }],
    ['path', { d: 'm8.5 4 7 4', key: 'm1xjk3' }],
    ['path', { d: 'm8.5 8 7-4', key: 't0m5j6' }],
    ['circle', { cx: '12', cy: '17', r: '5', key: 'qbz8iq' }],
  ],
  'notebook-dot': [
    ['path', { d: 'M16 11.75V22', key: '1a97l0' }],
    ['path', { d: 'M2 10h4', key: 'l0bgd4' }],
    ['path', { d: 'M2 14h4', key: '1gsvsf' }],
    ['path', { d: 'M2 18h4', key: '1bu2t1' }],
    ['path', { d: 'M2 6h4', key: 'aawbzj' }],
    ['path', { d: 'M20 11.75V20a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h5.65', key: '1h4mjg' }],
    ['circle', { cx: '18', cy: '5', r: '3', key: 'gq8acd' }],
  ],
  'notebook-pen': [
    ['path', { d: 'M13.4 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7.4', key: 're6nr2' }],
    ['path', { d: 'M2 6h4', key: 'aawbzj' }],
    ['path', { d: 'M2 10h4', key: 'l0bgd4' }],
    ['path', { d: 'M2 14h4', key: '1gsvsf' }],
    ['path', { d: 'M2 18h4', key: '1bu2t1' }],
    [
      'path',
      {
        d: 'M21.378 5.626a1 1 0 1 0-3.004-3.004l-5.01 5.012a2 2 0 0 0-.506.854l-.837 2.87a.5.5 0 0 0 .62.62l2.87-.837a2 2 0 0 0 .854-.506z',
        key: 'pqwjuv',
      },
    ],
  ],
  'notebook-tabs': [
    ['path', { d: 'M2 6h4', key: 'aawbzj' }],
    ['path', { d: 'M2 10h4', key: 'l0bgd4' }],
    ['path', { d: 'M2 14h4', key: '1gsvsf' }],
    ['path', { d: 'M2 18h4', key: '1bu2t1' }],
    ['rect', { width: '16', height: '20', x: '4', y: '2', rx: '2', key: '1nb95v' }],
    ['path', { d: 'M15 2v20', key: 'dcj49h' }],
    ['path', { d: 'M15 7h5', key: '1xj5lc' }],
    ['path', { d: 'M15 12h5', key: 'w5shd9' }],
    ['path', { d: 'M15 17h5', key: '1qaofu' }],
  ],
  'notebook-text': [
    ['path', { d: 'M2 6h4', key: 'aawbzj' }],
    ['path', { d: 'M2 10h4', key: 'l0bgd4' }],
    ['path', { d: 'M2 14h4', key: '1gsvsf' }],
    ['path', { d: 'M2 18h4', key: '1bu2t1' }],
    ['rect', { width: '16', height: '20', x: '4', y: '2', rx: '2', key: '1nb95v' }],
    ['path', { d: 'M9.5 8h5', key: '11mslq' }],
    ['path', { d: 'M9.5 12H16', key: 'ktog6x' }],
    ['path', { d: 'M9.5 16H14', key: 'p1seyn' }],
  ],
  notebook: [
    ['path', { d: 'M2 6h4', key: 'aawbzj' }],
    ['path', { d: 'M2 10h4', key: 'l0bgd4' }],
    ['path', { d: 'M2 14h4', key: '1gsvsf' }],
    ['path', { d: 'M2 18h4', key: '1bu2t1' }],
    ['rect', { width: '16', height: '20', x: '4', y: '2', rx: '2', key: '1nb95v' }],
    ['path', { d: 'M16 2v20', key: 'rotuqe' }],
  ],
  'notepad-text-dashed': [
    ['path', { d: 'M8 2v4', key: '1cmpym' }],
    ['path', { d: 'M12 2v4', key: '3427ic' }],
    ['path', { d: 'M16 2v4', key: '4m81vk' }],
    ['path', { d: 'M16 4h2a2 2 0 0 1 2 2v2', key: 'j91f56' }],
    ['path', { d: 'M20 12v2', key: 'w8o0tu' }],
    ['path', { d: 'M20 18v2a2 2 0 0 1-2 2h-1', key: '1c9ggx' }],
    ['path', { d: 'M13 22h-2', key: '191ugt' }],
    ['path', { d: 'M7 22H6a2 2 0 0 1-2-2v-2', key: '1rt9px' }],
    ['path', { d: 'M4 14v-2', key: '1v0sqh' }],
    ['path', { d: 'M4 8V6a2 2 0 0 1 2-2h2', key: '1mwabg' }],
    ['path', { d: 'M8 10h6', key: '3oa6kw' }],
    ['path', { d: 'M8 14h8', key: '1fgep2' }],
    ['path', { d: 'M8 18h5', key: '17enja' }],
  ],
  'notepad-text': [
    ['path', { d: 'M8 2v4', key: '1cmpym' }],
    ['path', { d: 'M12 2v4', key: '3427ic' }],
    ['path', { d: 'M16 2v4', key: '4m81vk' }],
    ['rect', { width: '16', height: '18', x: '4', y: '4', rx: '2', key: '1u9h20' }],
    ['path', { d: 'M8 10h6', key: '3oa6kw' }],
    ['path', { d: 'M8 14h8', key: '1fgep2' }],
    ['path', { d: 'M8 18h5', key: '17enja' }],
  ],
  numbers: [
    ['path', { d: 'm10 4 2.6-1.95a.25.25 0 0 1 .4.2V10', key: 'kb16xj' }],
    ['path', { d: 'M16 14.535A4 4 0 0 1 18 14a2 2 0 0 1 0 4 2 2 0 0 1 0 4 4 4 0 0 1-2-.535', key: '2f6w2z' }],
    ['path', { d: 'M8 22H4.5a.5.5 0 0 1-.5-.5c0-2.68 4-2.932 4-5.5a2 2 0 0 0-2-2 2.5 2.5 0 0 0-2 1', key: '1cu9jw' }],
  ],
  'nut-off': [
    [
      'path',
      {
        d: 'M11.868 11.868a.88.88 0 0 1-.488.252c-1.78.28-3.54-.17-4.88-.62 0 1.272-.229 3.578-.653 5.347a10 10 0 0 1-.417 1.363c-.21.52-.82.55-1.17.12a10 10 0 0 1 .677-13.393',
        key: '5ppgmc',
      },
    ],
    ['path', { d: 'M12.14 6.485a27.4 27.4 0 0 0 4.707-.638L20 9a7.23 7.23 0 0 1 1.706 7.05', key: '4j91ke' }],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
    [
      'path',
      {
        d: 'M20.707 20.707A1 1 0 0 1 20 21h-1c-1.069 0-1.648.242-2.485.552A7.2 7.2 0 0 1 9.002 20l-3.155-3.153',
        key: '1h1r0y',
      },
    ],
    ['path', { d: 'M8.356 2.7a10 10 0 0 1 9.974 1.56c.43.35.4.97-.12 1.17a10 10 0 0 1-1.363.417', key: '74wtbm' }],
  ],
  nut: [
    [
      'path',
      {
        d: 'M16.847 5.847 20 9a7.23 7.23 0 0 1 1.551 7.516C21.241 17.352 21 17.932 21 19v1a1 1 0 0 1-1 1h-1c-1.069 0-1.648.242-2.485.552A7.2 7.2 0 0 1 9.002 20l-3.155-3.153',
        key: 't1ufgd',
      },
    ],
    [
      'path',
      {
        d: 'M18.21 5.43c-1.71.69-5.07 1.07-6.71 1.07.46 1.38.91 2.74.61 4.88a.88.88 0 0 1-.73.74c-1.78.28-3.54-.17-4.88-.62 0 1.64-.38 5-1.07 6.71-.21.52-.82.55-1.17.12A10 10 0 0 1 18.33 4.26c.43.35.4.97-.12 1.17',
        key: '1yza42',
      },
    ],
    ['path', { d: 'M4.93 4.93 3 3a.7.7 0 0 1 0-1', key: 'x087yj' }],
  ],
  'octagon-exclamation-point': [
    ['path', { d: 'M12 16h.01', key: '1drbdi' }],
    ['path', { d: 'M12 8v4', key: '1got3b' }],
    [
      'path',
      {
        d: 'M15.312 2a2 2 0 0 1 1.414.586l4.688 4.688A2 2 0 0 1 22 8.688v6.624a2 2 0 0 1-.586 1.414l-4.688 4.688a2 2 0 0 1-1.414.586H8.688a2 2 0 0 1-1.414-.586l-4.688-4.688A2 2 0 0 1 2 15.312V8.688a2 2 0 0 1 .586-1.414l4.688-4.688A2 2 0 0 1 8.688 2z',
        key: '1fd625',
      },
    ],
  ],
  'octagon-minus': [
    [
      'path',
      {
        d: 'M2.586 16.726A2 2 0 0 1 2 15.312V8.688a2 2 0 0 1 .586-1.414l4.688-4.688A2 2 0 0 1 8.688 2h6.624a2 2 0 0 1 1.414.586l4.688 4.688A2 2 0 0 1 22 8.688v6.624a2 2 0 0 1-.586 1.414l-4.688 4.688a2 2 0 0 1-1.414.586H8.688a2 2 0 0 1-1.414-.586z',
        key: '2d38gg',
      },
    ],
    ['path', { d: 'M8 12h8', key: '1wcyev' }],
  ],
  'octagon-pause': [
    ['path', { d: 'M10 15V9', key: '1lckn7' }],
    ['path', { d: 'M14 15V9', key: '1muqhk' }],
    [
      'path',
      {
        d: 'M2.586 16.726A2 2 0 0 1 2 15.312V8.688a2 2 0 0 1 .586-1.414l4.688-4.688A2 2 0 0 1 8.688 2h6.624a2 2 0 0 1 1.414.586l4.688 4.688A2 2 0 0 1 22 8.688v6.624a2 2 0 0 1-.586 1.414l-4.688 4.688a2 2 0 0 1-1.414.586H8.688a2 2 0 0 1-1.414-.586z',
        key: '2d38gg',
      },
    ],
  ],
  'octagon-x': [
    ['path', { d: 'm15 9-6 6', key: '1uzhvr' }],
    [
      'path',
      {
        d: 'M2.586 16.726A2 2 0 0 1 2 15.312V8.688a2 2 0 0 1 .586-1.414l4.688-4.688A2 2 0 0 1 8.688 2h6.624a2 2 0 0 1 1.414.586l4.688 4.688A2 2 0 0 1 22 8.688v6.624a2 2 0 0 1-.586 1.414l-4.688 4.688a2 2 0 0 1-1.414.586H8.688a2 2 0 0 1-1.414-.586z',
        key: '2d38gg',
      },
    ],
    ['path', { d: 'm9 9 6 6', key: 'z0biqf' }],
  ],
  octagon: [
    [
      'path',
      {
        d: 'M2.586 16.726A2 2 0 0 1 2 15.312V8.688a2 2 0 0 1 .586-1.414l4.688-4.688A2 2 0 0 1 8.688 2h6.624a2 2 0 0 1 1.414.586l4.688 4.688A2 2 0 0 1 22 8.688v6.624a2 2 0 0 1-.586 1.414l-4.688 4.688a2 2 0 0 1-1.414.586H8.688a2 2 0 0 1-1.414-.586z',
        key: '2d38gg',
      },
    ],
  ],
  omega: [
    [
      'path',
      {
        d: 'M3 20h4.5a.5.5 0 0 0 .5-.5v-.282a.52.52 0 0 0-.247-.437 8 8 0 1 1 8.494-.001.52.52 0 0 0-.247.438v.282a.5.5 0 0 0 .5.5H21',
        key: '1x94xo',
      },
    ],
  ],
  opacity: [
    ['path', { d: 'M12 3h.01', key: 'n36tog' }],
    ['path', { d: 'M12 9h.01', key: '1cvtyr' }],
    ['path', { d: 'M15 6h.01', key: 'cblpky' }],
    ['path', { d: 'M18 3h.01', key: '1xyur4' }],
    ['path', { d: 'M21 6v13a2 2 0 0 1-2 2H6', key: 'lf5es5' }],
    ['path', { d: 'M3 12h.01', key: 'nlz23k' }],
    ['path', { d: 'M3 18h.01', key: '1tta3j' }],
    ['path', { d: 'M3 6h.01', key: '1rqtza' }],
    ['path', { d: 'M6 15h.01', key: 'ectzsy' }],
    ['path', { d: 'M6 3h.01', key: '126srn' }],
    ['path', { d: 'M6 9h.01', key: '1f3rd4' }],
    ['path', { d: 'M9 12h.01', key: '157uk2' }],
    ['path', { d: 'M9 6h.01', key: '1jrwtr' }],
  ],
  option: [
    ['path', { d: 'M14 3h7', key: '16f0ms' }],
    ['path', { d: 'M3 3h5.28a1 1 0 0 1 .948.684l5.544 16.632a1 1 0 0 0 .949.684H21', key: '1qf1im' }],
  ],
  orbit: [
    ['path', { d: 'M20.341 6.484A10 10 0 0 1 10.266 21.85', key: '1enhxb' }],
    ['path', { d: 'M3.659 17.516A10 10 0 0 1 13.74 2.152', key: '1crzgf' }],
    ['circle', { cx: '12', cy: '12', r: '3', key: '1v7zrd' }],
    ['circle', { cx: '19', cy: '5', r: '2', key: 'mhkx31' }],
    ['circle', { cx: '5', cy: '19', r: '2', key: 'v8kfzx' }],
  ],
  origami: [
    ['path', { d: 'M12 12V4a1 1 0 0 1 1-1h6.297a1 1 0 0 1 .651 1.759l-4.696 4.025', key: '1bx4vc' }],
    [
      'path',
      { d: 'm12 21-7.414-7.414A2 2 0 0 1 4 12.172V6.415a1.002 1.002 0 0 1 1.707-.707L20 20.009', key: '1h3km6' },
    ],
    [
      'path',
      {
        d: 'm12.214 3.381 8.414 14.966a1 1 0 0 1-.167 1.199l-1.168 1.163a1 1 0 0 1-.706.291H6.351a1 1 0 0 1-.625-.219L3.25 18.8a1 1 0 0 1 .631-1.781l4.165.027',
        key: '1hj4wg',
      },
    ],
  ],
  'package-2': [
    ['path', { d: 'M12 3v6', key: '1holv5' }],
    [
      'path',
      {
        d: 'M16.76 3a2 2 0 0 1 1.8 1.1l2.23 4.479a2 2 0 0 1 .21.891V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9.472a2 2 0 0 1 .211-.894L5.45 4.1A2 2 0 0 1 7.24 3z',
        key: '187q7i',
      },
    ],
    ['path', { d: 'M3.054 9.013h17.893', key: 'grwhos' }],
  ],
  'package-arrow-bend-up-left': [
    ['path', { d: 'M12 15.343V12l8.71-5', key: '1uofl4' }],
    ['path', { d: 'm17 22-3-3 3-3', key: 'bsuz5o' }],
    [
      'path',
      { d: 'M21 15V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4', key: 'h3ujna' },
    ],
    ['path', { d: 'M22 22v-1a2 2 0 0 0-2-2h-6', key: 'utwji7' }],
    ['path', { d: 'M3.29 7 12 12', key: 'h89wxi' }],
    ['path', { d: 'm7.5 4.27 9 5.15', key: '1c824w' }],
  ],
  'package-check': [
    ['path', { d: 'M12 22V12', key: 'd0xqtd' }],
    ['path', { d: 'm16 17 2 2 4-4', key: 'uh5qu3' }],
    [
      'path',
      {
        d: 'M21 11.127V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.729l7 4a2 2 0 0 0 2 .001l1.32-.753',
        key: 'kpkbpo',
      },
    ],
    ['path', { d: 'M3.29 7 12 12l8.71-5', key: '19ckod' }],
    ['path', { d: 'm7.5 4.27 8.997 5.148', key: '9yrvtv' }],
  ],
  'package-minus': [
    ['path', { d: 'M12 22V12', key: 'd0xqtd' }],
    ['path', { d: 'M16 17h6', key: '1ook5g' }],
    [
      'path',
      {
        d: 'M21 13V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.729l7 4a2 2 0 0 0 2 .001l1.675-.955',
        key: 'zu9avd',
      },
    ],
    ['path', { d: 'M3.29 7 12 12l8.71-5', key: '19ckod' }],
    ['path', { d: 'm7.5 4.27 8.997 5.148', key: '9yrvtv' }],
  ],
  'package-open': [
    ['path', { d: 'M12 22v-9', key: 'x3hkom' }],
    [
      'path',
      {
        d: 'M15.17 2.21a1.67 1.67 0 0 1 1.63 0L21 4.57a1.93 1.93 0 0 1 0 3.36L8.82 14.79a1.66 1.66 0 0 1-1.64 0L3 12.43a1.93 1.93 0 0 1 0-3.36z',
        key: 'rbvs32',
      },
    ],
    [
      'path',
      {
        d: 'M20 13v3.87a2.06 2.06 0 0 1-1.11 1.83l-6 3.08a1.93 1.93 0 0 1-1.78 0l-6-3.08A2.06 2.06 0 0 1 4 16.87V13',
        key: '1pmm1c',
      },
    ],
    [
      'path',
      {
        d: 'M21 12.43a1.93 1.93 0 0 0 0-3.36L8.83 2.2a1.64 1.64 0 0 0-1.63 0L3 4.57a1.93 1.93 0 0 0 0 3.36l12.18 6.86a1.64 1.64 0 0 0 1.63 0z',
        key: '1wc3uk',
      },
    ],
  ],
  'package-pen': [
    ['path', { d: 'M12 14.34V12l8.71-5', key: 'ho9avd' }],
    [
      'path',
      {
        d: 'M16.511 21.141a2 2 0 0 0 .854-.506l4.013-4.009a1 1 0 1 0-3.004-3.004l-4.01 4.012a2 2 0 0 0-.506.854l-.837 2.87a.5.5 0 0 0 .599.626z',
        key: 'i2plpz',
      },
    ],
    [
      'path',
      {
        d: 'M21 9.114V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l5.087 2.907',
        key: '18raqe',
      },
    ],
    ['path', { d: 'M3.29 7 12 12', key: 'h89wxi' }],
    ['path', { d: 'm7.5 4.27 9 5.15', key: '1c824w' }],
  ],
  'package-plus': [
    ['path', { d: 'M12 22V12', key: 'd0xqtd' }],
    ['path', { d: 'M16 17h6', key: '1ook5g' }],
    ['path', { d: 'M19 14v6', key: '1ckrd5' }],
    [
      'path',
      {
        d: 'M21 10.535V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.729l7 4a2 2 0 0 0 2 .001l1.675-.955',
        key: '28k6lz',
      },
    ],
    ['path', { d: 'M3.29 7 12 12l8.71-5', key: '19ckod' }],
    ['path', { d: 'm7.5 4.27 8.997 5.148', key: '9yrvtv' }],
  ],
  'package-question-mark': [
    ['path', { d: 'M12 22V12l8.71-5', key: '8akznp' }],
    [
      'path',
      {
        d: 'M21 10.342V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l2.33-1.332',
        key: '1jjx1o',
      },
    ],
    ['path', { d: 'M3.29 7 12 12', key: 'h89wxi' }],
    ['path', { d: 'm7.5 4.27 9 5.15', key: '1c824w' }],
    ['path', { d: 'M19 18.5c.5-1 2-1 2-2.5a2 2 0 0 0-2-2 2.5 2.5 0 0 0-2 1', key: 'xj5wbi' }],
    ['path', { d: 'M19 22h.01', key: '19b8iw' }],
  ],
  'package-search': [
    ['path', { d: 'M12 22V12', key: 'd0xqtd' }],
    ['path', { d: 'M20.27 18.27 22 20', key: 'er2am' }],
    [
      'path',
      {
        d: 'M21 10.498V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.729l7 4a2 2 0 0 0 2 .001l.98-.559',
        key: 'tok1h1',
      },
    ],
    ['path', { d: 'M3.29 7 12 12l8.71-5', key: '19ckod' }],
    ['path', { d: 'm7.5 4.27 8.997 5.148', key: '9yrvtv' }],
    ['circle', { cx: '18.5', cy: '16.5', r: '2.5', key: 'ke13xx' }],
  ],
  'package-x': [
    ['path', { d: 'M12 22V12', key: 'd0xqtd' }],
    ['path', { d: 'm16.5 14.5 5 5', key: 'ozpm51' }],
    ['path', { d: 'm16.5 19.5 5-5', key: 'syf6b9' }],
    [
      'path',
      {
        d: 'M21 10.5V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.729l7 4a2 2 0 0 0 2 .001l.13-.074',
        key: 'isw6gs',
      },
    ],
    ['path', { d: 'M3.29 7 12 12l8.71-5', key: '19ckod' }],
    ['path', { d: 'm7.5 4.27 8.997 5.148', key: '9yrvtv' }],
  ],
  package: [
    [
      'path',
      {
        d: 'M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z',
        key: '1a0edw',
      },
    ],
    ['path', { d: 'M12 22V12', key: 'd0xqtd' }],
    ['polyline', { points: '3.29 7 12 12 20.71 7', key: 'ousv84' }],
    ['path', { d: 'm7.5 4.27 9 5.15', key: '1c824w' }],
  ],
  'paint-bucket': [
    ['path', { d: 'M11 7 6 2', key: '1jwth8' }],
    ['path', { d: 'M18.992 12H2.041', key: 'xw1gg' }],
    [
      'path',
      {
        d: 'M21.145 18.38A3.34 3.34 0 0 1 20 16.5a3.3 3.3 0 0 1-1.145 1.88c-.575.46-.855 1.02-.855 1.595A2 2 0 0 0 20 22a2 2 0 0 0 2-2.025c0-.58-.285-1.13-.855-1.595',
        key: '1nkol4',
      },
    ],
    [
      'path',
      {
        d: 'm8.5 4.5 2.148-2.148a1.205 1.205 0 0 1 1.704 0l7.296 7.296a1.205 1.205 0 0 1 0 1.704l-7.592 7.592a3.615 3.615 0 0 1-5.112 0l-3.888-3.888a3.615 3.615 0 0 1 0-5.112L5.67 7.33',
        key: '1nk1rd',
      },
    ],
  ],
  'paint-gun': [
    [
      'path',
      {
        d: 'M11 10v-.172a2 2 0 0 1 .586-1.414l.828-.828A2 2 0 0 0 13 6.172V3a1 1 0 0 0-1-1H6a1 1 0 0 0-1 1v3.172a2 2 0 0 0 .586 1.414l.828.828A2 2 0 0 1 7 9.828V10',
        key: '5j62d1',
      },
    ],
    ['path', { d: 'm12 14-.81 3.242a1 1 0 0 1-.97.758H7', key: '1lbx28' }],
    ['path', { d: 'M13 12h1', key: 'igvka7' }],
    ['path', { d: 'M18.01 10h.01', key: '1wgmql' }],
    ['path', { d: 'M18.01 14h.01', key: '1wqclc' }],
    ['path', { d: 'M22.01 12h.01', key: '16psfj' }],
    ['path', { d: 'M22.01 16h.01', key: '16ziab' }],
    ['path', { d: 'M22.01 8h.01', key: '7o3asn' }],
    ['path', { d: 'm4 14-1.845 7.379A.5.5 0 0 0 2.64 22h2.58a1 1 0 0 0 .97-.758L8 14', key: 'h6fb2e' }],
    ['rect', { x: '2', y: '10', width: '11', height: '4', rx: '1', key: '1t74ym' }],
  ],
  'paint-roller': [
    ['rect', { width: '16', height: '6', x: '2', y: '2', rx: '2', key: 'jcyz7m' }],
    ['path', { d: 'M10 16v-2a2 2 0 0 1 2-2h8a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2', key: '1b9h7c' }],
    ['rect', { width: '4', height: '6', x: '8', y: '16', rx: '1', key: 'd6e7yl' }],
  ],
  'paintbrush-vertical': [
    ['path', { d: 'M10 2v2', key: '7u0qdc' }],
    ['path', { d: 'M14 2v4', key: 'qmzblu' }],
    ['path', { d: 'M17 2a1 1 0 0 1 1 1v9H6V3a1 1 0 0 1 1-1z', key: 'ycvu00' }],
    [
      'path',
      {
        d: 'M6 12a1 1 0 0 0-1 1v1a2 2 0 0 0 2 2h2a1 1 0 0 1 1 1v2.9a2 2 0 1 0 4 0V17a1 1 0 0 1 1-1h2a2 2 0 0 0 2-2v-1a1 1 0 0 0-1-1',
        key: 'iw4wnp',
      },
    ],
  ],
  paintbrush: [
    ['path', { d: 'm14.622 17.897-10.68-2.913', key: 'vj2p1u' }],
    [
      'path',
      {
        d: 'M18.376 2.622a1 1 0 1 1 3.002 3.002L17.36 9.643a.5.5 0 0 0 0 .707l.944.944a2.41 2.41 0 0 1 0 3.408l-.944.944a.5.5 0 0 1-.707 0L8.354 7.348a.5.5 0 0 1 0-.707l.944-.944a2.41 2.41 0 0 1 3.408 0l.944.944a.5.5 0 0 0 .707 0z',
        key: '18tc5c',
      },
    ],
    [
      'path',
      {
        d: 'M9 8c-1.804 2.71-3.97 3.46-6.583 3.948a.507.507 0 0 0-.302.819l7.32 8.883a1 1 0 0 0 1.185.204C12.735 20.405 16 16.792 16 15',
        key: 'ytzfxy',
      },
    ],
  ],
  palette: [
    [
      'path',
      {
        d: 'M12 22a1 1 0 0 1 0-20 10 9 0 0 1 10 9 5 5 0 0 1-5 5h-2.25a1.75 1.75 0 0 0-1.4 2.8l.3.4a1.75 1.75 0 0 1-1.4 2.8z',
        key: 'e79jfc',
      },
    ],
    ['circle', { cx: '13.5', cy: '6.5', r: '.5', fill: 'currentColor', key: '1okk4w' }],
    ['circle', { cx: '17.5', cy: '10.5', r: '.5', fill: 'currentColor', key: 'f64h9f' }],
    ['circle', { cx: '6.5', cy: '12.5', r: '.5', fill: 'currentColor', key: 'qy21gx' }],
    ['circle', { cx: '8.5', cy: '7.5', r: '.5', fill: 'currentColor', key: 'fotxhn' }],
  ],
  panda: [
    ['path', { d: 'M11.25 17.25h1.5L12 18z', key: '1wmwwj' }],
    ['path', { d: 'm15 12 2 2', key: 'k60wz4' }],
    ['path', { d: 'M17.902 6.599a8 8 0 0 0-.5-.5', key: '1hpval' }],
    [
      'path',
      {
        d: 'M2 14.5C2 19.47 6.48 22 12 22s10-2.53 10-7.5a10 10 0 0 0-1.3-4.83 4.5 4.5 0 1 0-7.05-5.5 8 8 0 0 0-3.3 0 4.5 4.5 0 1 0-7.04 5.5A10 10 0 0 0 2 14.5',
        key: 'fsvxqb',
      },
    ],
    ['path', { d: 'M6.099 6.599a8 8 0 0 1 .5-.5', key: '1mh6nx' }],
    ['path', { d: 'm9 12-2 2', key: '326nkw' }],
  ],
  'panel-bottom-close': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['path', { d: 'M3 15h18', key: '5xshup' }],
    ['path', { d: 'm15 8-3 3-3-3', key: '1oxy1z' }],
  ],
  'panel-bottom-dashed': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['path', { d: 'M14 15h1', key: '171nev' }],
    ['path', { d: 'M19 15h2', key: '1vnucp' }],
    ['path', { d: 'M3 15h2', key: '8bym0q' }],
    ['path', { d: 'M9 15h1', key: '1tg3ks' }],
  ],
  'panel-bottom-open': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['path', { d: 'M3 15h18', key: '5xshup' }],
    ['path', { d: 'm9 10 3-3 3 3', key: '11gsxs' }],
  ],
  'panel-bottom': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['path', { d: 'M3 15h18', key: '5xshup' }],
  ],
  'panel-left-close': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['path', { d: 'M9 3v18', key: 'fh3hqa' }],
    ['path', { d: 'm16 15-3-3 3-3', key: '14y99z' }],
  ],
  'panel-left-dashed': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['path', { d: 'M9 14v1', key: 'askpd8' }],
    ['path', { d: 'M9 19v2', key: '16tejx' }],
    ['path', { d: 'M9 3v2', key: '1noubl' }],
    ['path', { d: 'M9 9v1', key: '19ebxg' }],
  ],
  'panel-left-open': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['path', { d: 'M9 3v18', key: 'fh3hqa' }],
    ['path', { d: 'm14 9 3 3-3 3', key: '8010ee' }],
  ],
  'panel-left-right-dashed': [
    ['path', { d: 'M15 10V9', key: '4dkmfx' }],
    ['path', { d: 'M15 15v-1', key: '6a4afx' }],
    ['path', { d: 'M15 21v-2', key: '1qshmc' }],
    ['path', { d: 'M15 5V3', key: '1fk0mb' }],
    ['path', { d: 'M9 10V9', key: '1lazqi' }],
    ['path', { d: 'M9 15v-1', key: '9lx740' }],
    ['path', { d: 'M9 21v-2', key: '1fwk0n' }],
    ['path', { d: 'M9 5V3', key: '2q8zi6' }],
    ['rect', { x: '3', y: '3', width: '18', height: '18', rx: '2', key: 'h1oib' }],
  ],
  'panel-left': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['path', { d: 'M9 3v18', key: 'fh3hqa' }],
  ],
  'panel-right-close': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['path', { d: 'M15 3v18', key: '14nvp0' }],
    ['path', { d: 'm8 9 3 3-3 3', key: '12hl5m' }],
  ],
  'panel-right-dashed': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['path', { d: 'M15 14v1', key: 'ilsfch' }],
    ['path', { d: 'M15 19v2', key: '1fst2f' }],
    ['path', { d: 'M15 3v2', key: 'z204g4' }],
    ['path', { d: 'M15 9v1', key: 'z2a8b1' }],
  ],
  'panel-right-open': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['path', { d: 'M15 3v18', key: '14nvp0' }],
    ['path', { d: 'm10 15-3-3 3-3', key: '1pgupc' }],
  ],
  'panel-right': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['path', { d: 'M15 3v18', key: '14nvp0' }],
  ],
  'panel-top-bottom-dashed': [
    ['path', { d: 'M14 15h1', key: '171nev' }],
    ['path', { d: 'M14 9h1', key: 'l0svgy' }],
    ['path', { d: 'M19 15h2', key: '1vnucp' }],
    ['path', { d: 'M19 9h2', key: 'te2zfg' }],
    ['path', { d: 'M3 15h2', key: '8bym0q' }],
    ['path', { d: 'M3 9h2', key: '1h4ldw' }],
    ['path', { d: 'M9 15h1', key: '1tg3ks' }],
    ['path', { d: 'M9 9h1', key: '15jzuz' }],
    ['rect', { x: '3', y: '3', width: '18', height: '18', rx: '2', key: 'h1oib' }],
  ],
  'panel-top-close': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['path', { d: 'M3 9h18', key: '1pudct' }],
    ['path', { d: 'm9 16 3-3 3 3', key: '1idcnm' }],
  ],
  'panel-top-dashed': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['path', { d: 'M14 9h1', key: 'l0svgy' }],
    ['path', { d: 'M19 9h2', key: 'te2zfg' }],
    ['path', { d: 'M3 9h2', key: '1h4ldw' }],
    ['path', { d: 'M9 9h1', key: '15jzuz' }],
  ],
  'panel-top-open': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['path', { d: 'M3 9h18', key: '1pudct' }],
    ['path', { d: 'm15 14-3 3-3-3', key: 'g215vf' }],
  ],
  'panel-top': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['path', { d: 'M3 9h18', key: '1pudct' }],
  ],
  'panels-left-bottom': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['path', { d: 'M9 3v18', key: 'fh3hqa' }],
    ['path', { d: 'M9 15h12', key: '5ijen5' }],
  ],
  'panels-right-bottom': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['path', { d: 'M3 15h12', key: '1wkqb3' }],
    ['path', { d: 'M15 3v18', key: '14nvp0' }],
  ],
  'panels-top-left': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['path', { d: 'M3 9h18', key: '1pudct' }],
    ['path', { d: 'M9 21V9', key: '1oto5p' }],
  ],
  'paper-bag': [
    [
      'path',
      {
        d: 'M5.364 3.848C4 6 3 9.652 3 12.652V19a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5c0-2.334-1.816-4.668-2.622-7.002',
        key: '1c66l9',
      },
    ],
    [
      'path',
      {
        d: 'M7 3h11.379a2 2 0 0 1 1.789 1.106l.723 1.447A1 1 0 0 1 19.997 7h-8.525a2 2 0 0 1-1.789-1.106L8.79 4.105a2 2 0 1 0-3.579 1.789l2.261 4.522A5 5 0 0 1 8 12.652V21',
        key: '8hs01s',
      },
    ],
  ],
  paperclip: [
    [
      'path',
      {
        d: 'm16 6-8.414 8.586a2 2 0 0 0 2.829 2.829l8.414-8.586a4 4 0 1 0-5.657-5.657l-8.379 8.551a6 6 0 1 0 8.485 8.485l8.379-8.551',
        key: '1miecu',
      },
    ],
  ],
  parasol: [
    ['path', { d: 'M12.5 11.134 18.196 21', key: 'gf58kt' }],
    [
      'path',
      {
        d: 'M20.425 5.299a10 10 0 0 0-16.941 9.78c.183.563.843.774 1.355.478L20.16 6.711c.512-.296.66-.973.264-1.413',
        key: 'znqfe4',
      },
    ],
    ['path', { d: 'M21 21H3', key: 'oafrgs' }],
  ],
  parentheses: [
    ['path', { d: 'M8 21s-4-3-4-9 4-9 4-9', key: 'uto9ud' }],
    ['path', { d: 'M16 3s4 3 4 9-4 9-4 9', key: '4w2vsq' }],
  ],
  park: [
    ['path', { d: 'M12 18h10', key: '1c50yy' }],
    ['path', { d: 'M13.248 9.998A4.5 4.5 0 0 0 11.75 8.6V8a1 1 0 0 0-7.5 0 4.9 4.9 0 0 0 2.25 9H8', key: 't0a46z' }],
    ['path', { d: 'm15 14-2 6', key: 'u1moqn' }],
    ['path', { d: 'm19 14 2 6', key: 'ceqmri' }],
    ['path', { d: 'M21 14h-8', key: 'jf2tjg' }],
    ['path', { d: 'M8 20v-5.922a2 2 0 0 0-.586-1.414L6.5 11.75', key: '4fcolv' }],
    ['path', { d: 'M9.205 12.795 8 14', key: 'z0drss' }],
    ['circle', { cx: '19', cy: '6', r: '2', key: '1yudst' }],
  ],
  'parking-meter': [
    ['path', { d: 'M11 15h2', key: '199qp6' }],
    ['path', { d: 'M12 12v3', key: '158kv8' }],
    ['path', { d: 'M12 19v3', key: 'npa21l' }],
    [
      'path',
      { d: 'M15.282 19a1 1 0 0 0 .948-.68l2.37-6.988a7 7 0 1 0-13.2 0l2.37 6.988a1 1 0 0 0 .948.68z', key: '1jofit' },
    ],
    ['path', { d: 'M9 9a3 3 0 1 1 6 0', key: 'jdoeu8' }],
  ],
  'party-popper': [
    ['path', { d: 'M10 2.015a3 3 0 0 1 .836 3.216', key: 's43g51' }],
    [
      'path',
      {
        d: 'M14.53 8.849c0-.798.37-1.596 1.755-1.596 1.126 0 1.855-.515 1.855-1.684C18.153 2.948 20.6 2 22 2',
        key: '15ylgo',
      },
    ],
    ['path', { d: 'M15 2h.01', key: '1cjtqr' }],
    ['path', { d: 'M21 16h.01', key: 'dumedw' }],
    ['path', { d: 'M22 11.764a3 3 0 0 0-4.246.247', key: 'zqsngl' }],
    ['path', { d: 'M22 7h.01', key: 'itd3qf' }],
    ['path', { d: 'M3.828 15.828 8.13 20.13', key: 'hjnat6' }],
    ['path', { d: 'm5.46 11.462 7.001 7', key: '1nf3g4' }],
    ['path', { d: 'M6 3h.01', key: '126srn' }],
    [
      'path',
      {
        d: 'M6.591 8.465a1 1 0 0 1 1.585-.249l7.595 7.454a1 1 0 0 1-.341 1.646l-12.134 4.68A1 1 0 0 1 2 20.713L6.54 8.579z',
        key: '1y0181',
      },
    ],
  ],
  pause: [
    ['rect', { x: '14', y: '3', width: '5', height: '18', rx: '1', key: 'kaeet6' }],
    ['rect', { x: '5', y: '3', width: '5', height: '18', rx: '1', key: '1wsw3u' }],
  ],
  'paw-print': [
    ['circle', { cx: '11', cy: '4', r: '2', key: 'vol9p0' }],
    ['circle', { cx: '18', cy: '8', r: '2', key: '17gozi' }],
    ['circle', { cx: '20', cy: '16', r: '2', key: '1v9bxh' }],
    [
      'path',
      {
        d: 'M9 10a5 5 0 0 1 5 5v3.5a3.5 3.5 0 0 1-6.84 1.045q-.64-2.065-2.7-2.705A3.5 3.5 0 0 1 5.5 10Z',
        key: 's7ey7o',
      },
    ],
  ],
  'pc-case': [
    ['rect', { width: '14', height: '20', x: '5', y: '2', rx: '2', key: '1uq1d7' }],
    ['path', { d: 'M15 14h.01', key: '1kp3bh' }],
    ['path', { d: 'M9 6h6', key: 'dgm16u' }],
    ['path', { d: 'M9 10h6', key: '9gxzsh' }],
  ],
  'pen-line': [
    ['path', { d: 'M13 21h8', key: '1jsn5i' }],
    [
      'path',
      {
        d: 'M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z',
        key: '1a8usu',
      },
    ],
  ],
  'pen-off': [
    [
      'path',
      {
        d: 'm10 10-6.157 6.162a2 2 0 0 0-.5.833l-1.322 4.36a.5.5 0 0 0 .622.624l4.358-1.323a2 2 0 0 0 .83-.5L14 13.982',
        key: 'bjo8r8',
      },
    ],
    ['path', { d: 'm12.829 7.172 4.359-4.346a1 1 0 1 1 3.986 3.986l-4.353 4.353', key: '16h5ne' }],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
  ],
  'pen-tool': [
    [
      'path',
      {
        d: 'm18 13-.654-4.736a4 4 0 0 0-2.756-3.266l-9.163-2.9a2 2 0 0 0-2.017.493l-.82.819a2 2 0 0 0-.492 2.017l2.9 9.163a4 4 0 0 0 3.266 2.756L13 18',
        key: 'xomle8',
      },
    ],
    [
      'path',
      {
        d: 'M18.648 12.352a1.205 1.205 0 0 1 1.704 0l1.296 1.296a1.205 1.205 0 0 1 0 1.704l-6.296 6.296a1.205 1.205 0 0 1-1.704 0l-1.296-1.296a1.205 1.205 0 0 1 0-1.704z',
        key: '1l2y8y',
      },
    ],
    ['path', { d: 'm3 3 6.586 6.586', key: '1igwcn' }],
    ['circle', { cx: '11', cy: '11', r: '2', key: 'xmgehs' }],
  ],
  pen: [
    [
      'path',
      {
        d: 'M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z',
        key: '1a8usu',
      },
    ],
  ],
  'pencil-line': [
    ['path', { d: 'M13 21h8', key: '1jsn5i' }],
    ['path', { d: 'm15 5 4 4', key: '1mk7zo' }],
    [
      'path',
      {
        d: 'M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z',
        key: '1a8usu',
      },
    ],
  ],
  'pencil-off': [
    [
      'path',
      {
        d: 'm10 10-6.157 6.162a2 2 0 0 0-.5.833l-1.322 4.36a.5.5 0 0 0 .622.624l4.358-1.323a2 2 0 0 0 .83-.5L14 13.982',
        key: 'bjo8r8',
      },
    ],
    ['path', { d: 'm12.829 7.172 4.359-4.346a1 1 0 1 1 3.986 3.986l-4.353 4.353', key: '16h5ne' }],
    ['path', { d: 'm15 5 4 4', key: '1mk7zo' }],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
  ],
  'pencil-ruler': [
    ['path', { d: 'M13 7 8.7 2.7a2.41 2.41 0 0 0-3.4 0L2.7 5.3a2.41 2.41 0 0 0 0 3.4L7 13', key: 'orapub' }],
    ['path', { d: 'm8 6 2-2', key: '115y1s' }],
    ['path', { d: 'm18 16 2-2', key: 'ee94s4' }],
    ['path', { d: 'm17 11 4.3 4.3c.94.94.94 2.46 0 3.4l-2.6 2.6c-.94.94-2.46.94-3.4 0L11 17', key: 'cfq27r' }],
    [
      'path',
      {
        d: 'M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z',
        key: '1a8usu',
      },
    ],
    ['path', { d: 'm15 5 4 4', key: '1mk7zo' }],
  ],
  'pencil-sparkles': [
    ['path', { d: 'M10 3H8', key: 'mzdi2d' }],
    ['path', { d: 'm15.007 5.008 3.987 3.986', key: '1scubj' }],
    ['path', { d: 'M20 15v4', key: 'nmhudv' }],
    [
      'path',
      {
        d: 'M21.174 6.813a2.82 2.82 0 0 0-3.986-3.987L3.842 16.175a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z',
        key: 'fs0856',
      },
    ],
    ['path', { d: 'M22 17h-4', key: '1sj068' }],
    ['path', { d: 'M4 5v4', key: '13jjxc' }],
    ['path', { d: 'M6 7H2', key: '8zbtv0' }],
    ['path', { d: 'M9 2v2', key: '165o2o' }],
  ],
  pencil: [
    [
      'path',
      {
        d: 'M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z',
        key: '1a8usu',
      },
    ],
    ['path', { d: 'm15 5 4 4', key: '1mk7zo' }],
  ],
  pentagon: [
    [
      'path',
      {
        d: 'M10.83 2.38a2 2 0 0 1 2.34 0l8 5.74a2 2 0 0 1 .73 2.25l-3.04 9.26a2 2 0 0 1-1.9 1.37H7.04a2 2 0 0 1-1.9-1.37L2.1 10.37a2 2 0 0 1 .73-2.25z',
        key: '2hea0t',
      },
    ],
  ],
  percent: [
    ['line', { x1: '19', x2: '5', y1: '5', y2: '19', key: '1x9vlm' }],
    ['circle', { cx: '6.5', cy: '6.5', r: '2.5', key: '4mh3h7' }],
    ['circle', { cx: '17.5', cy: '17.5', r: '2.5', key: '1mdrzq' }],
  ],
  'perfume-bottle': [
    ['path', { d: 'M5 22h6.072', key: 'rm4fxj' }],
    ['path', { d: 'M15 5c8-1 8.328 7.676 5 9.536', key: '15fodz' }],
    ['path', { d: 'M15.802 10.308C14.776 9.465 14 8.496 14 7', key: 'y2ww1j' }],
    ['path', { d: 'M2 2h.01', key: 't85c5s' }],
    ['path', { d: 'M2 7h.01', key: '4rb8c5' }],
    ['path', { d: 'M5 4.5h.01', key: '1v53bk' }],
    ['path', { d: 'M8.127 22A8 8 0 0 1 4 15a3 3 0 0 1 .879-2.121C6.879 10.879 10 10 10 7', key: '1b0zoc' }],
    ['circle', { cx: '18', cy: '18', r: '4', key: 'lned0m' }],
    ['rect', { x: '9', y: '2', width: '6', height: '5', rx: '1', key: '1wlw2z' }],
  ],
  'person-arms-spread': [
    ['path', { d: 'M12 8v6', key: '1ib9pf' }],
    ['path', { d: 'm16 21-.59-1.27A32.6 32.6 0 0 0 12 14a32.6 32.6 0 0 0-3.41 5.73L8 21', key: 'kqdntc' }],
    ['path', { d: 'M5 6s3.5 2 7 2 7-2 7-2', key: 'bp6qwo' }],
    ['circle', { cx: '12', cy: '4', r: '1', fill: 'currentColor', key: 'rt54ux' }],
  ],
  'person-cycling': [
    [
      'path',
      {
        d: 'M12 17.5v-2.672a2 2 0 0 0-.586-1.414l-2.006-2.006a.5.5 0 0 1 .053-.754l3.116-2.337a.5.5 0 0 1 .716.123l1.113 1.67a2 2 0 0 0 1.664.89H17',
        key: 'v1bs9e',
      },
    ],
    ['circle', { cx: '16', cy: '5', r: '1', fill: 'currentColor', key: '1muppj' }],
    ['circle', { cx: '18.5', cy: '17.5', r: '3.5', key: '15x4ox' }],
    ['circle', { cx: '5.5', cy: '17.5', r: '3.5', key: '1noe27' }],
  ],
  'person-ellipse': [
    ['path', { d: 'M12 7v5.077', key: '1t1vqb' }],
    ['path', { d: 'm14 18-.097-.679A13.6 13.6 0 0 0 12 12.077a13.6 13.6 0 0 0-1.903 5.244L10 18', key: 'ah8y92' }],
    [
      'path',
      {
        d: 'M6.43 14.678C3.758 15.396 2 16.616 2 18c0 2.21 4.477 4 10 4s10-1.79 10-4c0-1.384-1.758-2.604-4.43-3.322',
        key: 'gtuka2',
      },
    ],
    ['path', { d: 'M8 11s1.932-4 4-4 4 4 4 4', key: '12dubg' }],
    ['circle', { cx: '12', cy: '3', r: '1', fill: 'currentColor', key: '1gx9a2' }],
  ],
  'person-height': [
    ['path', { d: 'm11 21-.578-1.734A26.6 26.6 0 0 0 8 14a26.6 26.6 0 0 0-2.422 5.266L5 21', key: '1ue7sc' }],
    ['path', { d: 'M21 12h-4', key: '13puj4' }],
    ['path', { d: 'M21 16h-2', key: '1rzl7p' }],
    ['path', { d: 'M21 20h-4', key: 'kuwfyf' }],
    ['path', { d: 'M21 4h-4', key: '1uyk3x' }],
    ['path', { d: 'M21 8h-2', key: 'e0sdkr' }],
    ['path', { d: 'M3 13s2.415-5 5-5 5 5 5 5', key: 'ootzzg' }],
    ['path', { d: 'M8 8v6', key: 'aieo6v' }],
    ['circle', { cx: '8', cy: '4', r: '1', fill: 'currentColor', key: 'kolgrm' }],
  ],
  'person-running': [
    ['path', { d: 'M14 21v-3.599a2 2 0 0 0-.857-1.64l-1.886-1.314a2 2 0 0 1-.74-2.317L12 8', key: 'aovzzp' }],
    [
      'path',
      {
        d: 'M19 11h-2.173a1 1 0 0 1-.835-.45L14.904 8.9a2 2 0 0 0-1.67-.9H9.597a2 2 0 0 0-1.485.66L6 11',
        key: 'wo6f4r',
      },
    ],
    ['path', { d: 'M4 19h2.354a2 2 0 0 0 1.725-.988l.58-.988', key: '14toqz' }],
    ['circle', { cx: '13', cy: '4', r: '1', fill: 'currentColor', key: '6x9z2w' }],
  ],
  'person-sitting': [
    ['path', { d: 'M13 18h-2.959a3 3 0 0 1-2.959-2.507L6 9', key: '1obovv' }],
    ['path', { d: 'M17 21v-6a1 1 0 0 0-1-1h-4.153a1 1 0 0 1-.986-.836L10 8', key: '1wremp' }],
    ['circle', { cx: '10', cy: '4', r: '1', fill: 'currentColor', key: '1x4mwr' }],
  ],
  'person-swimming': [
    ['path', { d: 'm11 10-4 5', key: 'z8x3iy' }],
    ['path', { d: 'M2 15q2.5 2 5 0t5 0 5 0 5 0', key: '2gtq7z' }],
    ['path', { d: 'M2 20q2.5 2 5 0t5 0 5 0 5 0', key: 'lrx93t' }],
    ['path', { d: 'M6 4s.17 4.706 5 6c.978.262 2.092.617 2.745 1C16.315 12.507 17 15 17 15', key: '8xy0cl' }],
    ['circle', { cx: '14.914', cy: '6.414', r: '1', fill: 'currentColor', key: '1rhe7u' }],
  ],
  'person-walking-cane': [
    ['path', { d: 'm12 21-1.796-5.069a2 2 0 0 0-.693-.937l-1.56-1.16a1 1 0 0 1-.4-.893L8 8', key: '1t4nf1' }],
    [
      'path',
      {
        d: 'm21 21-6-9h-1.392a2 2 0 0 1-1.696-.94l-1.325-2.12A2 2 0 0 0 8.893 8H7.385a2 2 0 0 0-.743.143l-1.436.575a2 2 0 0 0-1.046.962L3 12',
        key: 'v9csrr',
      },
    ],
    ['path', { d: 'm3 21 2.035-1.645a2 2 0 0 0 .696-1.122l.384-1.733', key: '1ykrxw' }],
    ['circle', { cx: '9', cy: '4', r: '1', fill: 'currentColor', key: '1yy71v' }],
  ],
  'person-walking-stick': [
    ['path', { d: 'm15 21-1.774-4.119a2 2 0 0 0-.694-.85l-2.275-1.584a2 2 0 0 1-.74-2.317L11 8', key: '1t3dqe' }],
    ['path', { d: 'M19 21v-9', key: 'zqeafy' }],
    ['path', { d: 'm4 21 2.429-1.62a2 2 0 0 0 .788-1.031l.442-1.325', key: '1tppo0' }],
    [
      'path',
      {
        d: 'm5 12 1.16-2.32a2 2 0 0 1 1.046-.962l1.436-.575A2 2 0 0 1 9.385 8h2.379a2 2 0 0 1 1.789 1.106l1.036 2.071a2 2 0 0 0 1.303 1.046L19 13',
        key: '1nw395',
      },
    ],
    ['circle', { cx: '12', cy: '4', r: '1', fill: 'currentColor', key: 'rt54ux' }],
  ],
  'person-walking': [
    ['path', { d: 'm17 21-1.774-4.119a2 2 0 0 0-.694-.85l-2.275-1.584a2 2 0 0 1-.74-2.317L13 8', key: '1qi2uo' }],
    ['path', { d: 'm6 21 2.429-1.62a2 2 0 0 0 .788-1.031l.442-1.325', key: '10jhhx' }],
    [
      'path',
      {
        d: 'm7 12 1.16-2.32a2 2 0 0 1 1.046-.962l1.436-.575A2 2 0 0 1 11.385 8h2.174a2 2 0 0 1 1.897 1.367l.282.847a2 2 0 0 0 1.003 1.156L18 12',
        key: '7yhdot',
      },
    ],
    ['circle', { cx: '14', cy: '4', r: '1', fill: 'currentColor', key: 'ph7qe7' }],
  ],
  'person-wheelchair-mobility': [
    ['path', { d: 'M13.76 17.5a5 5 0 0 0-6.88-6', key: '2qq6rc' }],
    ['path', { d: 'M18 19v-5.78a1 1 0 0 0-1.196-.98L13 13', key: '7ev2qy' }],
    ['path', { d: 'M4.24 14.5a5 5 0 0 0 6.88 6', key: '10kmtu' }],
    ['path', { d: 'm5 8 2.527-2.527a1 1 0 0 1 1.091-.215l4.802 2a.5.5 0 0 1 .215.753L11.14 11.5', key: 'gw8268' }],
    ['circle', { cx: '16', cy: '4', r: '1', fill: 'currentColor', key: '1j6u0g' }],
  ],
  'person-wheelchair': [
    ['path', { d: 'M5 13a5 5 0 0 0 8 6', key: 'duuv1b' }],
    ['path', { d: 'M9 11h4', key: 'ir6y7m' }],
    ['path', { d: 'M9 8v6a1 1 0 0 0 1 1h5.256a1 1 0 0 1 .958.713l1.072 3.574a1 1 0 0 0 .958.713H19', key: 'dcpft5' }],
    ['circle', { cx: '9', cy: '4', r: '1', fill: 'currentColor', key: '1yy71v' }],
  ],
  person: [
    ['path', { d: 'M12 8v6', key: '1ib9pf' }],
    ['path', { d: 'm15 21-.578-1.734A26.6 26.6 0 0 0 12 14a26.6 26.6 0 0 0-2.422 5.266L9 21', key: 'v3m57b' }],
    ['path', { d: 'M7 13s2.415-5 5-5 5 5 5 5', key: 'xkfoq0' }],
    ['circle', { cx: '12', cy: '4', r: '1', fill: 'currentColor', key: 'rt54ux' }],
  ],
  'persons-holding-hands': [
    ['path', { d: 'm10 21-.578-1.734A26.6 26.6 0 0 0 7 14a26.6 26.6 0 0 0-2.422 5.266L4 21', key: '1b3izc' }],
    ['path', { d: 'M17 8v6', key: 'i1koll' }],
    ['path', { d: 'M2 13s2.415-5 5-5 5 5 5 5 2.415-5 5-5 5 5 5 5', key: '1hxq0z' }],
    ['path', { d: 'm20 21-.578-1.734A26.6 26.6 0 0 0 17 14a26.6 26.6 0 0 0-2.422 5.266L14 21', key: 'byqp2g' }],
    ['path', { d: 'M7 8v6', key: '13zgr2' }],
    ['circle', { cx: '17', cy: '4', r: '1', fill: 'currentColor', key: 'yayuos' }],
    ['circle', { cx: '7', cy: '4', r: '1', fill: 'currentColor', key: '8ffy4t' }],
  ],
  phi: [
    ['path', { d: 'M12 2v20', key: 't6zp3m' }],
    ['circle', { cx: '12', cy: '12', r: '7', key: 'fim9np' }],
  ],
  'philippine-peso': [
    ['path', { d: 'M4 12h16', key: '1lakjw' }],
    ['path', { d: 'M4 8h16', key: 'y22wk4' }],
    ['path', { d: 'M6 20V5a1 1 0 0 1 1-1h5a6 6 0 0 1 0 12H6', key: '1fx35i' }],
  ],
  'phone-call': [
    ['path', { d: 'M13 2a9 9 0 0 1 9 9', key: '1itnx2' }],
    ['path', { d: 'M13 6a5 5 0 0 1 5 5', key: '11nki7' }],
    [
      'path',
      {
        d: 'M13.832 16.568a1 1 0 0 0 1.213-.303l.355-.465A2 2 0 0 1 17 15h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2A18 18 0 0 1 2 4a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v3a2 2 0 0 1-.8 1.6l-.468.351a1 1 0 0 0-.292 1.233 14 14 0 0 0 6.392 6.384',
        key: '9njp5v',
      },
    ],
  ],
  'phone-forwarded': [
    ['path', { d: 'M14 6h8', key: 'yd68k4' }],
    ['path', { d: 'm18 2 4 4-4 4', key: 'pucp1d' }],
    [
      'path',
      {
        d: 'M13.832 16.568a1 1 0 0 0 1.213-.303l.355-.465A2 2 0 0 1 17 15h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2A18 18 0 0 1 2 4a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v3a2 2 0 0 1-.8 1.6l-.468.351a1 1 0 0 0-.292 1.233 14 14 0 0 0 6.392 6.384',
        key: '9njp5v',
      },
    ],
  ],
  'phone-incoming': [
    ['path', { d: 'M16 2v6h6', key: '1mfrl5' }],
    ['path', { d: 'm22 2-6 6', key: '6f0sa0' }],
    [
      'path',
      {
        d: 'M13.832 16.568a1 1 0 0 0 1.213-.303l.355-.465A2 2 0 0 1 17 15h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2A18 18 0 0 1 2 4a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v3a2 2 0 0 1-.8 1.6l-.468.351a1 1 0 0 0-.292 1.233 14 14 0 0 0 6.392 6.384',
        key: '9njp5v',
      },
    ],
  ],
  'phone-log': [
    [
      'path',
      {
        d: 'M13.832 16.568a1 1 0 0 0 1.213-.303l.355-.465A2 2 0 0 1 17 15h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2A18 18 0 0 1 2 4a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v3a2 2 0 0 1-.8 1.6l-.468.351a1 1 0 0 0-.292 1.233 14 14 0 0 0 6.392 6.384',
        key: '9njp5v',
      },
    ],
    ['path', { d: 'M14.396 4.171h7.171', key: 'qkdnsb' }],
    ['path', { d: 'M17.343 8.17h4.224', key: 'cclf0d' }],
  ],
  'phone-missed': [
    ['path', { d: 'm16 2 6 6', key: '1gw87d' }],
    ['path', { d: 'm22 2-6 6', key: '6f0sa0' }],
    [
      'path',
      {
        d: 'M13.832 16.568a1 1 0 0 0 1.213-.303l.355-.465A2 2 0 0 1 17 15h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2A18 18 0 0 1 2 4a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v3a2 2 0 0 1-.8 1.6l-.468.351a1 1 0 0 0-.292 1.233 14 14 0 0 0 6.392 6.384',
        key: '9njp5v',
      },
    ],
  ],
  'phone-off': [
    [
      'path',
      {
        d: 'M10.1 13.9a14 14 0 0 0 3.732 2.668 1 1 0 0 0 1.213-.303l.355-.465A2 2 0 0 1 17 15h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2 18 18 0 0 1-12.728-5.272',
        key: '1wngk7',
      },
    ],
    ['path', { d: 'M22 2 2 22', key: 'y4kqgn' }],
    [
      'path',
      {
        d: 'M4.76 13.582A18 18 0 0 1 2 4a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v3a2 2 0 0 1-.8 1.6l-.468.351a1 1 0 0 0-.292 1.233 14 14 0 0 0 .244.473',
        key: '10hv5p',
      },
    ],
  ],
  'phone-outgoing': [
    ['path', { d: 'm16 8 6-6', key: 'oawc05' }],
    ['path', { d: 'M22 8V2h-6', key: 'oqy2zc' }],
    [
      'path',
      {
        d: 'M13.832 16.568a1 1 0 0 0 1.213-.303l.355-.465A2 2 0 0 1 17 15h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2A18 18 0 0 1 2 4a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v3a2 2 0 0 1-.8 1.6l-.468.351a1 1 0 0 0-.292 1.233 14 14 0 0 0 6.392 6.384',
        key: '9njp5v',
      },
    ],
  ],
  phone: [
    [
      'path',
      {
        d: 'M13.832 16.568a1 1 0 0 0 1.213-.303l.355-.465A2 2 0 0 1 17 15h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2A18 18 0 0 1 2 4a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v3a2 2 0 0 1-.8 1.6l-.468.351a1 1 0 0 0-.292 1.233 14 14 0 0 0 6.392 6.384',
        key: '9njp5v',
      },
    ],
  ],
  pi: [
    ['line', { x1: '9', x2: '9', y1: '4', y2: '20', key: 'ovs5a5' }],
    ['path', { d: 'M4 7c0-1.7 1.3-3 3-3h13', key: '10pag4' }],
    ['path', { d: 'M18 20c-1.7 0-3-1.3-3-3V4', key: '1gaosr' }],
  ],
  piano: [
    ['path', { d: 'M10 13v4', key: '5krxfa' }],
    ['path', { d: 'M14 13v4', key: '72xrsi' }],
    ['path', { d: 'M18 13v4', key: '1i7sbu' }],
    ['path', { d: 'M2 13h20', key: '5evz65' }],
    [
      'path',
      {
        d: 'M22 11.5A3.5 3.5 0 0 0 18.5 8a3.52 3.52 0 0 1-3.173-2A7 7 0 0 0 2 9v10a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2z',
        key: '12e1og',
      },
    ],
    ['path', { d: 'M6 13v4', key: '9v0cap' }],
  ],
  pickaxe: [
    ['path', { d: 'm14 13-8.381 8.38a1 1 0 0 1-3.001-3L11 9.999', key: '1lw9ds' }],
    [
      'path',
      {
        d: 'M15.973 4.027A13 13 0 0 0 5.902 2.373c-1.398.342-1.092 2.158.277 2.601a19.9 19.9 0 0 1 5.822 3.024',
        key: 'ffj4ej',
      },
    ],
    [
      'path',
      {
        d: 'M16.001 11.999a19.9 19.9 0 0 1 3.024 5.824c.444 1.369 2.26 1.676 2.603.278A13 13 0 0 0 20 8.069',
        key: '8tj4zw',
      },
    ],
    [
      'path',
      {
        d: 'M18.352 3.352a1.205 1.205 0 0 0-1.704 0l-5.296 5.296a1.205 1.205 0 0 0 0 1.704l2.296 2.296a1.205 1.205 0 0 0 1.704 0l5.296-5.296a1.205 1.205 0 0 0 0-1.704z',
        key: 'hh6h97',
      },
    ],
  ],
  'picture-in-picture-2': [
    ['path', { d: 'M21 9V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v10c0 1.1.9 2 2 2h4', key: 'daa4of' }],
    ['rect', { width: '10', height: '7', x: '12', y: '13', rx: '2', key: '1nb8gs' }],
  ],
  'picture-in-picture': [
    ['path', { d: 'M2 10h6V4', key: 'zwrco' }],
    ['path', { d: 'm2 4 6 6', key: 'ug085t' }],
    ['path', { d: 'M21 10V7a2 2 0 0 0-2-2h-7', key: 'git5jr' }],
    ['path', { d: 'M3 14v2a2 2 0 0 0 2 2h3', key: '1f7fh3' }],
    ['rect', { x: '12', y: '14', width: '10', height: '7', rx: '1', key: '1wjs3o' }],
  ],
  'piggy-bank': [
    [
      'path',
      {
        d: 'M11 17h3v2a1 1 0 0 0 1 1h2a1 1 0 0 0 1-1v-3a3.16 3.16 0 0 0 2-2h1a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1h-1a5 5 0 0 0-2-4V3a4 4 0 0 0-3.2 1.6l-.3.4H11a6 6 0 0 0-6 6v1a5 5 0 0 0 2 4v3a1 1 0 0 0 1 1h2a1 1 0 0 0 1-1z',
        key: '1piglc',
      },
    ],
    ['path', { d: 'M16 10h.01', key: '1m94wz' }],
    ['path', { d: 'M2 8v1a2 2 0 0 0 2 2h1', key: '1env43' }],
  ],
  'pilcrow-left': [
    ['path', { d: 'M14 3v11', key: 'mlfb7b' }],
    ['path', { d: 'M14 9h-3a3 3 0 0 1 0-6h9', key: '1ulc19' }],
    ['path', { d: 'M18 3v11', key: '1phi0r' }],
    ['path', { d: 'M22 18H2l4-4', key: 'yt65j9' }],
    ['path', { d: 'm6 22-4-4', key: '6jgyf5' }],
  ],
  'pilcrow-right': [
    ['path', { d: 'M10 3v11', key: 'o3l5kj' }],
    ['path', { d: 'M10 9H7a1 1 0 0 1 0-6h8', key: '1wb1nc' }],
    ['path', { d: 'M14 3v11', key: 'mlfb7b' }],
    ['path', { d: 'm18 14 4 4H2', key: '4r8io1' }],
    ['path', { d: 'm22 18-4 4', key: '1hjjrd' }],
  ],
  pilcrow: [
    ['path', { d: 'M13 4v16', key: '8vvj80' }],
    ['path', { d: 'M17 4v16', key: '7dpous' }],
    ['path', { d: 'M19 4H9.5a4.5 4.5 0 0 0 0 9H13', key: 'sh4n9v' }],
  ],
  'pill-bottle': [
    ['path', { d: 'M18 11h-4a1 1 0 0 0-1 1v5a1 1 0 0 0 1 1h4', key: '17ldeb' }],
    ['path', { d: 'M6 7v13a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V7', key: 'nc37y6' }],
    ['rect', { width: '16', height: '5', x: '4', y: '2', rx: '1', key: '3jeezo' }],
  ],
  pill: [
    ['path', { d: 'm10.5 20.5 10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7', key: '65s0o' }],
    ['path', { d: 'm8.5 8.5 7 7', key: 'rvfmvr' }],
  ],
  'pin-off': [
    ['path', { d: 'M12 17v5', key: 'bb1du9' }],
    ['path', { d: 'M15 9.34V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H7.89', key: 'znwnzq' }],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
    ['path', { d: 'M9 9v1.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h11', key: 'c9qhm2' }],
  ],
  pin: [
    ['path', { d: 'M12 17v5', key: 'bb1du9' }],
    [
      'path',
      {
        d: 'M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z',
        key: '1nkz8b',
      },
    ],
  ],
  pipette: [
    [
      'path',
      {
        d: 'm12 9-8.414 8.414A2 2 0 0 0 3 18.828v1.344a2 2 0 0 1-.586 1.414A2 2 0 0 1 3.828 21h1.344a2 2 0 0 0 1.414-.586L15 12',
        key: '1y3wsu',
      },
    ],
    ['path', { d: 'm18 9 .4.4a1 1 0 1 1-3 3l-3.8-3.8a1 1 0 1 1 3-3l.4.4 3.4-3.4a1 1 0 1 1 3 3z', key: '110lr1' }],
    ['path', { d: 'm2 22 .414-.414', key: 'jhxm08' }],
  ],
  pizza: [
    ['path', { d: 'm12 14-1 1', key: '11onhr' }],
    ['path', { d: 'm13.75 18.25-1.25 1.42', key: '1yisr3' }],
    ['path', { d: 'M17.775 5.654a15.68 15.68 0 0 0-12.121 12.12', key: '1qtqk6' }],
    ['path', { d: 'M18.8 9.3a1 1 0 0 0 2.1 7.7', key: 'fbbbr2' }],
    [
      'path',
      {
        d: 'M21.964 20.732a1 1 0 0 1-1.232 1.232l-18-5a1 1 0 0 1-.695-1.232A19.68 19.68 0 0 1 15.732 2.037a1 1 0 0 1 1.232.695z',
        key: '1hyfdd',
      },
    ],
  ],
  'plane-landing': [
    ['path', { d: 'M2 22h20', key: '272qi7' }],
    [
      'path',
      {
        d: 'M3.77 10.77 2 9l2-4.5 1.1.55c.55.28.9.84.9 1.45s.35 1.17.9 1.45L8 8.5l3-6 1.05.53a2 2 0 0 1 1.09 1.52l.72 5.4a2 2 0 0 0 1.09 1.52l4.4 2.2c.42.22.78.55 1.01.96l.6 1.03c.49.88-.06 1.98-1.06 2.1l-1.18.15c-.47.06-.95-.02-1.37-.24L4.29 11.15a2 2 0 0 1-.52-.38',
        key: 'quy1eh',
      },
    ],
  ],
  'plane-off': [
    ['path', { d: 'M16.328 10.672 19.5 7.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5l-3.172 3.172', key: 'euwu9s' }],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
    [
      'path',
      {
        d: 'M6.594 6.594 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2l-.394-1.794',
        key: '1j0e9x',
      },
    ],
  ],
  'plane-takeoff': [
    ['path', { d: 'M2 22h20', key: '272qi7' }],
    [
      'path',
      {
        d: 'M6.36 17.4 4 17l-2-4 1.1-.55a2 2 0 0 1 1.8 0l.17.1a2 2 0 0 0 1.8 0L8 12 5 6l.9-.45a2 2 0 0 1 2.09.2l4.02 3a2 2 0 0 0 2.1.2l4.19-2.06a2.4 2.4 0 0 1 1.73-.17L21 7a1.4 1.4 0 0 1 .87 1.99l-.38.76c-.23.46-.6.84-1.07 1.08L7.58 17.2a2 2 0 0 1-1.22.18Z',
        key: 'hs6snp',
      },
    ],
  ],
  plane: [
    [
      'path',
      {
        d: 'M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2',
        key: 'iq9xt2',
      },
    ],
  ],
  'plant-pot': [
    [
      'path',
      {
        d: 'M14 8.536V6a4 4 0 0 1 4-4h1.5a.5.5 0 0 1 .5.5V4a4 4 0 0 1-4 4 4 4 0 0 0-4 4 5 5 0 0 1-8-4 5 5 0 0 1 8 4c0 2 1 3 1 5',
        key: 'hswcse',
      },
    ],
    ['path', { d: 'm18 17-1.085 3.58A2 2 0 0 1 15 22H9.002a2 2 0 0 1-1.913-1.418L6 17', key: '15rurj' }],
    ['path', { d: 'M5 17h14', key: '74xsq1' }],
  ],
  'play-off': [
    ['path', { d: 'm10.215 4.56 9.79 5.71a2 2 0 0 1 .003 3.458l-.393.23', key: 'fdtkwz' }],
    ['path', { d: 'm16.042 16.042-8.034 4.686A2 2 0 0 1 5 19V5', key: '1c8hxg' }],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
  ],
  play: [
    [
      'path',
      { d: 'M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z', key: '10ikf1' },
    ],
  ],
  'playing-card': [
    [
      'path',
      {
        d: 'M12.832 8.445a1 1 0 0 0-1.589-.098l-2.075 3.098a1 1 0 0 0 0 1.11l2 3a1 1 0 0 0 1.664 0l2-3a1 1 0 0 0 0-1.11z',
        key: '1gvd63',
      },
    ],
    ['rect', { x: '5', y: '2', width: '14', height: '20', rx: '2', key: '1k0ky4' }],
  ],
  'playing-cards-fan': [
    [
      'path',
      {
        d: 'M12.65 7.65a2 2 0 0 1 2.629-1.046l5.51 2.374a2 2 0 0 1 1.046 2.628l-3.957 9.184a2 2 0 0 1-2.628 1.046l-5.51-2.374a2 2 0 0 1-1.046-2.628z',
        key: '1rupyp',
      },
    ],
    ['path', { d: 'M18 7.777V4a2 2 0 0 0-2-2h-6a2 2 0 0 0-2 2v10a2 2 0 0 0 1.137 1.805', key: 'qgrl4y' }],
    [
      'path',
      { d: 'm8 4.389-4.364.809a2 2 0 0 0-1.602 2.33l1.822 9.833a2 2 0 0 0 2.331 1.602l2.542-.47', key: '1gv2e2' },
    ],
  ],
  'playing-cards': [
    [
      'path',
      {
        d: 'M14.832 8.445a1 1 0 0 0-1.589-.098l-2.075 3.098a1 1 0 0 0 0 1.11l2 3a1 1 0 0 0 1.664 0l2-3a1 1 0 0 0 0-1.11z',
        key: 'wcrqq8',
      },
    ],
    ['path', { d: 'm7.18 20.827-5-11a2 2 0 0 1 .993-2.647L7 5.44', key: 'fefdfu' }],
    ['rect', { x: '7', y: '2', width: '14', height: '20', rx: '2', key: 'p3xopd' }],
  ],
  'plug-2': [
    ['path', { d: 'M9 2v6', key: '17ngun' }],
    ['path', { d: 'M15 2v6', key: 's7yy2p' }],
    ['path', { d: 'M12 17v5', key: 'bb1du9' }],
    ['path', { d: 'M5 8h14', key: 'pcz4l3' }],
    ['path', { d: 'M6 11V8h12v3a6 6 0 1 1-12 0', key: '1noqqw' }],
  ],
  'plug-zap': [
    ['path', { d: 'M6.3 20.3a2.4 2.4 0 0 0 3.4 0L12 18l-6-6-2.3 2.3a2.4 2.4 0 0 0 0 3.4Z', key: 'goz73y' }],
    ['path', { d: 'm2 22 3-3', key: '19mgm9' }],
    ['path', { d: 'M7.5 13.5 10 11', key: '7xgeeb' }],
    ['path', { d: 'M10.5 16.5 13 14', key: '10btkg' }],
    ['path', { d: 'm18 3-4 4h6l-4 4', key: '16psg9' }],
  ],
  plug: [
    ['path', { d: 'M12 22v-5', key: '1ega77' }],
    ['path', { d: 'M15 8V2', key: '18g5xt' }],
    ['path', { d: 'M17 8a1 1 0 0 1 1 1v4a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1z', key: '1xoxul' }],
    ['path', { d: 'M9 8V2', key: '14iosj' }],
  ],
  plus: [
    ['path', { d: 'M5 12h14', key: '1ays0h' }],
    ['path', { d: 'M12 5v14', key: 's699le' }],
  ],
  'pocket-knife': [
    ['path', { d: 'M3 2v1c0 1 2 1 2 2S3 6 3 7s2 1 2 2-2 1-2 2 2 1 2 2', key: '19w3oe' }],
    ['path', { d: 'M18 6h.01', key: '1v4wsw' }],
    ['path', { d: 'M6 18h.01', key: 'uhywen' }],
    ['path', { d: 'M20.83 8.83a4 4 0 0 0-5.66-5.66l-12 12a4 4 0 1 0 5.66 5.66Z', key: '6fykxj' }],
    ['path', { d: 'M18 11.66V22a4 4 0 0 0 4-4V6', key: '1utzek' }],
  ],
  podium: [
    ['path', { d: 'M12 6V2h-1', key: '1hv4eo' }],
    [
      'path',
      {
        d: 'M9 15a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v5a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1v-3a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1',
        key: '1jvw5n',
      },
    ],
    ['path', { d: 'M9 21V11a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v10', key: 'rgi5dp' }],
  ],
  'pointer-off': [
    ['path', { d: 'M10 4.5V4a2 2 0 0 0-2.41-1.957', key: 'jsi14n' }],
    ['path', { d: 'M13.9 8.4a2 2 0 0 0-1.26-1.295', key: 'hirc7f' }],
    ['path', { d: 'M21.7 16.2A8 8 0 0 0 22 14v-3a2 2 0 1 0-4 0v-1a2 2 0 0 0-3.63-1.158', key: '1jxb2e' }],
    [
      'path',
      { d: 'm7 15-1.8-1.8a2 2 0 0 0-2.79 2.86L6 19.7a7.74 7.74 0 0 0 6 2.3h2a8 8 0 0 0 5.657-2.343', key: '10r7hm' },
    ],
    ['path', { d: 'M6 6v8', key: 'tv5xkp' }],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
  ],
  pointer: [
    ['path', { d: 'M22 14a8 8 0 0 1-8 8', key: '56vcr3' }],
    ['path', { d: 'M18 11v-1a2 2 0 0 0-2-2 2 2 0 0 0-2 2', key: '15y3ke' }],
    ['path', { d: 'M14 10V9a2 2 0 0 0-2-2 2 2 0 0 0-2 2v1', key: 'a9sjhz' }],
    ['path', { d: 'M10 9.5V4a2 2 0 0 0-2-2 2 2 0 0 0-2 2v10', key: '1a2yhn' }],
    [
      'path',
      {
        d: 'M18 11a2 2 0 1 1 4 0v3a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15',
        key: 'g6ys72',
      },
    ],
  ],
  popcorn: [
    ['path', { d: 'M18 8a2 2 0 0 0 0-4 2 2 0 0 0-4 0 2 2 0 0 0-4 0 2 2 0 0 0-4 0 2 2 0 0 0 0 4', key: '10td1f' }],
    ['path', { d: 'M10 22 9 8', key: 'yjptiv' }],
    ['path', { d: 'm14 22 1-14', key: '8jwc8b' }],
    [
      'path',
      { d: 'M20 8c.5 0 .9.4.8 1l-2.6 12c-.1.5-.7 1-1.2 1H7c-.6 0-1.1-.4-1.2-1L3.2 9c-.1-.6.3-1 .8-1Z', key: '1qo33t' },
    ],
  ],
  popsicle: [
    [
      'path',
      { d: 'M18.6 14.4c.8-.8.8-2 0-2.8l-8.1-8.1a4.95 4.95 0 1 0-7.1 7.1l8.1 8.1c.9.7 2.1.7 2.9-.1Z', key: '1o68ps' },
    ],
    ['path', { d: 'm22 22-5.5-5.5', key: '17o70y' }],
  ],
  'pound-sterling': [
    ['path', { d: 'M17 18a2 2 0 0 1-2 2H5a3 3 0 0 0 3-3V8a4 4 0 0 1 8 0', key: 'k296ya' }],
    ['path', { d: 'M6 12h7', key: '1re8yl' }],
  ],
  'power-off': [
    ['path', { d: 'M18.36 6.64A9 9 0 0 1 20.77 15', key: 'dxknvb' }],
    ['path', { d: 'M6.16 6.16a9 9 0 1 0 12.68 12.68', key: '1x7qb5' }],
    ['path', { d: 'M12 2v4', key: '3427ic' }],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
  ],
  power: [
    ['path', { d: 'M12 2v10', key: 'mnfbl' }],
    ['path', { d: 'M18.4 6.6a9 9 0 1 1-12.77.04', key: 'obofu9' }],
  ],
  presentation: [
    ['path', { d: 'M2 3h20', key: '91anmk' }],
    ['path', { d: 'M21 3v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V3', key: '2k9sn8' }],
    ['path', { d: 'm7 21 5-5 5 5', key: 'bip4we' }],
  ],
  'printer-3d': [
    ['path', { d: 'M10 11v1', key: 'jskgh' }],
    ['path', { d: 'M12 8h8', key: '1lhi5i' }],
    ['path', { d: 'M15 20v-3a1 1 0 0 0-1-1H9a1 1 0 0 0-1 1v3', key: '1q57eq' }],
    ['path', { d: 'M4 20h16', key: '14thso' }],
    ['path', { d: 'M4 22V4a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v18', key: 'de7x08' }],
    ['path', { d: 'M4 8h4', key: '1nzhgk' }],
    [
      'path',
      {
        d: 'M8.635 10.093A2 2 0 0 1 8 8.631V7a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v2a1 1 0 0 1-.293.707l-1 1a1 1 0 0 1-1.414 0z',
        key: '2f99xt',
      },
    ],
  ],
  'printer-check': [
    ['path', { d: 'M13.5 22H7a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v.5', key: 'qeb09x' }],
    ['path', { d: 'm16 19 2 2 4-4', key: '1b14m6' }],
    ['path', { d: 'M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v2', key: '1md90i' }],
    ['path', { d: 'M6 9V3a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v6', key: '1itne7' }],
  ],
  'printer-x': [
    ['path', { d: 'M12.531 22H7a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1h6.377', key: '1w39xo' }],
    ['path', { d: 'm16.5 16.5 5 5', key: 'zc9lw7' }],
    ['path', { d: 'm16.5 21.5 5-5', key: '1fr29m' }],
    ['path', { d: 'M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v1.5', key: '18he39' }],
    ['path', { d: 'M6 9V3a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v6', key: '1itne7' }],
  ],
  printer: [
    ['path', { d: 'M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2', key: '143wyd' }],
    ['path', { d: 'M6 9V3a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v6', key: '1itne7' }],
    ['rect', { x: '6', y: '14', width: '12', height: '8', rx: '1', key: '1ue0tg' }],
  ],
  projector: [
    ['path', { d: 'M5 7 3 5', key: '1yys58' }],
    ['path', { d: 'M9 6V3', key: '1ptz9u' }],
    ['path', { d: 'm13 7 2-2', key: '1w3vmq' }],
    ['circle', { cx: '9', cy: '13', r: '3', key: '1mma13' }],
    ['path', { d: 'M11.83 12H20a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h2.17', key: '2frwzc' }],
    ['path', { d: 'M16 16h2', key: 'dnq2od' }],
  ],
  proportions: [
    ['rect', { width: '20', height: '16', x: '2', y: '4', rx: '2', key: '18n3k1' }],
    ['path', { d: 'M12 9v11', key: '1fnkrn' }],
    ['path', { d: 'M2 9h13a2 2 0 0 1 2 2v9', key: '11z3ex' }],
  ],
  puzzle: [
    [
      'path',
      {
        d: 'M15.39 4.39a1 1 0 0 0 1.68-.474 2.5 2.5 0 1 1 3.014 3.015 1 1 0 0 0-.474 1.68l1.683 1.682a2.414 2.414 0 0 1 0 3.414L19.61 15.39a1 1 0 0 1-1.68-.474 2.5 2.5 0 1 0-3.014 3.015 1 1 0 0 1 .474 1.68l-1.683 1.682a2.414 2.414 0 0 1-3.414 0L8.61 19.61a1 1 0 0 0-1.68.474 2.5 2.5 0 1 1-3.014-3.015 1 1 0 0 0 .474-1.68l-1.683-1.682a2.414 2.414 0 0 1 0-3.414L4.39 8.61a1 1 0 0 1 1.68.474 2.5 2.5 0 1 0 3.014-3.015 1 1 0 0 1-.474-1.68l1.683-1.682a2.414 2.414 0 0 1 3.414 0z',
        key: 'w46dr5',
      },
    ],
  ],
  pyramid: [
    [
      'path',
      {
        d: 'M2.5 16.88a1 1 0 0 1-.32-1.43l9-13.02a1 1 0 0 1 1.64 0l9 13.01a1 1 0 0 1-.32 1.44l-8.51 4.86a2 2 0 0 1-1.98 0Z',
        key: 'aenxs0',
      },
    ],
    ['path', { d: 'M12 2v20', key: 't6zp3m' }],
  ],
  'qr-code': [
    ['rect', { width: '5', height: '5', x: '3', y: '3', rx: '1', key: '1tu5fj' }],
    ['rect', { width: '5', height: '5', x: '16', y: '3', rx: '1', key: '1v8r4q' }],
    ['rect', { width: '5', height: '5', x: '3', y: '16', rx: '1', key: '1x03jg' }],
    ['path', { d: 'M21 16h-3a2 2 0 0 0-2 2v3', key: '177gqh' }],
    ['path', { d: 'M21 21v.01', key: 'ents32' }],
    ['path', { d: 'M12 7v3a2 2 0 0 1-2 2H7', key: '8crl2c' }],
    ['path', { d: 'M3 12h.01', key: 'nlz23k' }],
    ['path', { d: 'M12 3h.01', key: 'n36tog' }],
    ['path', { d: 'M12 16v.01', key: '133mhm' }],
    ['path', { d: 'M16 12h1', key: '1slzba' }],
    ['path', { d: 'M21 12v.01', key: '1lwtk9' }],
    ['path', { d: 'M12 21v-1', key: '1880an' }],
  ],
  'question-mark': [
    ['path', { d: 'M12 15c0-2.48 5-2.99 5-6.5a5 4.5 0 0 0-10 0', key: '136cm8' }],
    ['path', { d: 'M12 20h.01', key: 'zekei9' }],
  ],
  quote: [
    [
      'path',
      {
        d: 'M16 3a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2 1 1 0 0 1 1 1v1a2 2 0 0 1-2 2 1 1 0 0 0-1 1v2a1 1 0 0 0 1 1 6 6 0 0 0 6-6V5a2 2 0 0 0-2-2z',
        key: 'rib7q0',
      },
    ],
    [
      'path',
      {
        d: 'M5 3a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2 1 1 0 0 1 1 1v1a2 2 0 0 1-2 2 1 1 0 0 0-1 1v2a1 1 0 0 0 1 1 6 6 0 0 0 6-6V5a2 2 0 0 0-2-2z',
        key: '1ymkrd',
      },
    ],
  ],
  rabbit: [
    ['path', { d: 'M13 16a3 3 0 0 1 2.24 5', key: '1epib5' }],
    ['path', { d: 'M18 12h.01', key: 'yjnet6' }],
    [
      'path',
      {
        d: 'M18 21h-8a4 4 0 0 1-4-4 7 7 0 0 1 7-7h.2L9.6 6.4a1 1 0 1 1 2.8-2.8L15.8 7h.2c3.3 0 6 2.7 6 6v1a2 2 0 0 1-2 2h-1a3 3 0 0 0-3 3',
        key: 'ue9ozu',
      },
    ],
    ['path', { d: 'M20 8.54V4a2 2 0 1 0-4 0v3', key: '49iql8' }],
    ['path', { d: 'M7.612 12.524a3 3 0 1 0-1.6 4.3', key: '1e33i0' }],
  ],
  radar: [
    ['path', { d: 'M19.07 4.93A10 10 0 0 0 6.99 3.34', key: 'z3du51' }],
    ['path', { d: 'M4 6h.01', key: 'oypzma' }],
    ['path', { d: 'M2.29 9.62a10 10 0 1 0 19.02-1.27', key: 'uxxui8' }],
    ['path', { d: 'M16.24 7.76a6 6 0 1 0-8.01 8.91', key: '3f92ms' }],
    ['path', { d: 'M12 18h.01', key: 'mhygvu' }],
    ['path', { d: 'M17.99 11.66a6 6 0 0 1-2.22 5.01', key: '1a22kg' }],
    ['circle', { cx: '12', cy: '12', r: '2', key: '1c9p78' }],
    ['path', { d: 'm13.41 10.59 5.66-5.66', key: 'mhq4k0' }],
  ],
  radiation: [
    ['path', { d: 'M12 12h.01', key: '1mp3jc' }],
    [
      'path',
      {
        d: 'M14 15.464a4 4 0 0 1-4 0l-2.472 4.282a1 1 0 0 0 .465 1.416 10 10 0 0 0 8.014 0 1 1 0 0 0 .465-1.416z',
        key: 'j1zsi4',
      },
    ],
    [
      'path',
      {
        d: 'M16 12a4 4 0 0 0-2-3.464l2.472-4.282a1 1 0 0 1 1.46-.305 10 10 0 0 1 4.006 6.94A1 1 0 0 1 21 12z',
        key: '163ggk',
      },
    ],
    [
      'path',
      {
        d: 'M8 12a4 4 0 0 1 2-3.464L7.528 4.254a1 1 0 0 0-1.46-.305 10 10 0 0 0-4.006 6.94A1 1 0 0 0 3 12z',
        key: '1l9i0b',
      },
    ],
  ],
  radical: [
    [
      'path',
      {
        d: 'M3 12h3.28a1 1 0 0 1 .948.684l2.298 7.934a.5.5 0 0 0 .96-.044L13.82 4.771A1 1 0 0 1 14.792 4H21',
        key: '1mqj8i',
      },
    ],
  ],
  'radio-off': [
    ['path', { d: 'M13.414 13.414a2 2 0 1 1-2.828-2.828', key: 'srl686' }],
    ['path', { d: 'M16.247 7.761a6 6 0 0 1 1.744 4.572', key: '1h86sp' }],
    ['path', { d: 'M19.075 4.933a10 10 0 0 1 2.234 10.72', key: '1n13k4' }],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
    ['path', { d: 'M4.925 19.067a10 10 0 0 1 0-14.134', key: '1q22gi' }],
    ['path', { d: 'M7.753 16.239a6 6 0 0 1 0-8.478', key: 'r2q7qm' }],
  ],
  'radio-receiver': [
    ['path', { d: 'M5 16v2', key: 'g5qcv5' }],
    ['path', { d: 'M19 16v2', key: '1gbaio' }],
    ['rect', { width: '20', height: '8', x: '2', y: '8', rx: '2', key: 'vjsjur' }],
    ['path', { d: 'M18 12h.01', key: 'yjnet6' }],
  ],
  'radio-tower': [
    ['path', { d: 'M4.9 16.1C1 12.2 1 5.8 4.9 1.9', key: 's0qx1y' }],
    ['path', { d: 'M7.8 4.7a6.14 6.14 0 0 0-.8 7.5', key: '1idnkw' }],
    ['circle', { cx: '12', cy: '9', r: '2', key: '1092wv' }],
    ['path', { d: 'M16.2 4.8c2 2 2.26 5.11.8 7.47', key: 'ojru2q' }],
    ['path', { d: 'M19.1 1.9a9.96 9.96 0 0 1 0 14.1', key: 'rhi7fg' }],
    ['path', { d: 'M9.5 18h5', key: 'mfy3pd' }],
    ['path', { d: 'm8 22 4-11 4 11', key: '25yftu' }],
  ],
  radio: [
    ['path', { d: 'M16.247 7.761a6 6 0 0 1 0 8.478', key: '1fwjs5' }],
    ['path', { d: 'M19.075 4.933a10 10 0 0 1 0 14.134', key: 'ehdyv1' }],
    ['path', { d: 'M4.925 19.067a10 10 0 0 1 0-14.134', key: '1q22gi' }],
    ['path', { d: 'M7.753 16.239a6 6 0 0 1 0-8.478', key: 'r2q7qm' }],
    ['circle', { cx: '12', cy: '12', r: '2', key: '1c9p78' }],
  ],
  radius: [
    ['path', { d: 'M20.34 17.52a10 10 0 1 0-2.82 2.82', key: 'fydyku' }],
    ['circle', { cx: '19', cy: '19', r: '2', key: '17f5cg' }],
    ['path', { d: 'm13.41 13.41 4.18 4.18', key: '1gqbwc' }],
    ['circle', { cx: '12', cy: '12', r: '2', key: '1c9p78' }],
  ],
  rainbow: [
    ['path', { d: 'M22 17a10 10 0 0 0-20 0', key: 'ozegv' }],
    ['path', { d: 'M6 17a6 6 0 0 1 12 0', key: '5giftw' }],
    ['path', { d: 'M10 17a2 2 0 0 1 4 0', key: 'gnsikk' }],
  ],
  rat: [
    ['path', { d: 'M13 22H4a2 2 0 0 1 0-4h12', key: 'bt3f23' }],
    ['path', { d: 'M13.236 18a3 3 0 0 0-2.2-5', key: '1tbvmo' }],
    ['path', { d: 'M16 9h.01', key: '1bdo4e' }],
    [
      'path',
      {
        d: 'M16.82 3.94a3 3 0 1 1 3.237 4.868l1.815 2.587a1.5 1.5 0 0 1-1.5 2.1l-2.872-.453a3 3 0 0 0-3.5 3',
        key: '9ch7kn',
      },
    ],
    ['path', { d: 'M17 4.988a3 3 0 1 0-5.2 2.052A7 7 0 0 0 4 14.015 4 4 0 0 0 8 18', key: '3s7e9i' }],
  ],
  ratio: [
    ['rect', { width: '12', height: '20', x: '6', y: '2', rx: '2', key: '1oxtiu' }],
    ['rect', { width: '20', height: '12', x: '2', y: '6', rx: '2', key: '9lu3g6' }],
  ],
  'receipt-cent': [
    ['path', { d: 'M12 7v10', key: 'jspqdw' }],
    ['path', { d: 'M14.828 14.829a4 4 0 0 1-5.656 0 4 4 0 0 1 0-5.657 4 4 0 0 1 5.656 0', key: 'qvqont' }],
    [
      'path',
      {
        d: 'M4 3a1 1 0 0 1 1-1 1.3 1.3 0 0 1 .7.2l.933.6a1.3 1.3 0 0 0 1.4 0l.934-.6a1.3 1.3 0 0 1 1.4 0l.933.6a1.3 1.3 0 0 0 1.4 0l.933-.6a1.3 1.3 0 0 1 1.4 0l.934.6a1.3 1.3 0 0 0 1.4 0l.933-.6A1.3 1.3 0 0 1 19 2a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1 1.3 1.3 0 0 1-.7-.2l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.934.6a1.3 1.3 0 0 1-1.4 0l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-1.4 0l-.934-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-.7.2 1 1 0 0 1-1-1z',
        key: 'ycz6yz',
      },
    ],
  ],
  'receipt-euro': [
    ['path', { d: 'M15.828 14.829a4 4 0 0 1-5.656 0 4 4 0 0 1 0-5.657 4 4 0 0 1 5.656 0', key: '16zdw4' }],
    [
      'path',
      {
        d: 'M4 3a1 1 0 0 1 1-1 1.3 1.3 0 0 1 .7.2l.933.6a1.3 1.3 0 0 0 1.4 0l.934-.6a1.3 1.3 0 0 1 1.4 0l.933.6a1.3 1.3 0 0 0 1.4 0l.933-.6a1.3 1.3 0 0 1 1.4 0l.934.6a1.3 1.3 0 0 0 1.4 0l.933-.6A1.3 1.3 0 0 1 19 2a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1 1.3 1.3 0 0 1-.7-.2l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.934.6a1.3 1.3 0 0 1-1.4 0l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-1.4 0l-.934-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-.7.2 1 1 0 0 1-1-1z',
        key: 'ycz6yz',
      },
    ],
    ['path', { d: 'M8 12h5', key: '1g6qi8' }],
  ],
  'receipt-indian-rupee': [
    [
      'path',
      {
        d: 'M4 3a1 1 0 0 1 1-1 1.3 1.3 0 0 1 .7.2l.933.6a1.3 1.3 0 0 0 1.4 0l.934-.6a1.3 1.3 0 0 1 1.4 0l.933.6a1.3 1.3 0 0 0 1.4 0l.933-.6a1.3 1.3 0 0 1 1.4 0l.934.6a1.3 1.3 0 0 0 1.4 0l.933-.6A1.3 1.3 0 0 1 19 2a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1 1.3 1.3 0 0 1-.7-.2l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.934.6a1.3 1.3 0 0 1-1.4 0l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-1.4 0l-.934-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-.7.2 1 1 0 0 1-1-1z',
        key: 'ycz6yz',
      },
    ],
    ['path', { d: 'M8 11h8', key: 'vwpz6n' }],
    ['path', { d: 'M8 7h8', key: 'i86dvs' }],
    ['path', { d: 'M9 7a4 4 0 0 1 0 8H8l3 2', key: '1xaco0' }],
  ],
  'receipt-japanese-yen': [
    ['path', { d: 'm12 10 3-3', key: '1mc12w' }],
    [
      'path',
      {
        d: 'M4 3a1 1 0 0 1 1-1 1.3 1.3 0 0 1 .7.2l.933.6a1.3 1.3 0 0 0 1.4 0l.934-.6a1.3 1.3 0 0 1 1.4 0l.933.6a1.3 1.3 0 0 0 1.4 0l.933-.6a1.3 1.3 0 0 1 1.4 0l.934.6a1.3 1.3 0 0 0 1.4 0l.933-.6A1.3 1.3 0 0 1 19 2a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1 1.3 1.3 0 0 1-.7-.2l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.934.6a1.3 1.3 0 0 1-1.4 0l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-1.4 0l-.934-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-.7.2 1 1 0 0 1-1-1z',
        key: 'ycz6yz',
      },
    ],
    ['path', { d: 'M9 11h6', key: '1fldmi' }],
    ['path', { d: 'M9 15h6', key: 'cctwl0' }],
    ['path', { d: 'm9 7 3 3v7', key: '1x0cue' }],
  ],
  'receipt-pound-sterling': [
    ['path', { d: 'M10 17V9.5a1 1 0 0 1 5 0', key: 'td22vl' }],
    [
      'path',
      {
        d: 'M4 3a1 1 0 0 1 1-1 1.3 1.3 0 0 1 .7.2l.933.6a1.3 1.3 0 0 0 1.4 0l.934-.6a1.3 1.3 0 0 1 1.4 0l.933.6a1.3 1.3 0 0 0 1.4 0l.933-.6a1.3 1.3 0 0 1 1.4 0l.934.6a1.3 1.3 0 0 0 1.4 0l.933-.6A1.3 1.3 0 0 1 19 2a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1 1.3 1.3 0 0 1-.7-.2l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.934.6a1.3 1.3 0 0 1-1.4 0l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-1.4 0l-.934-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-.7.2 1 1 0 0 1-1-1z',
        key: 'ycz6yz',
      },
    ],
    ['path', { d: 'M8 13h5', key: '1k9z8w' }],
    ['path', { d: 'M8 17h7', key: '8mjdqu' }],
  ],
  'receipt-russian-ruble': [
    [
      'path',
      {
        d: 'M4 3a1 1 0 0 1 1-1 1.3 1.3 0 0 1 .7.2l.933.6a1.3 1.3 0 0 0 1.4 0l.934-.6a1.3 1.3 0 0 1 1.4 0l.933.6a1.3 1.3 0 0 0 1.4 0l.933-.6a1.3 1.3 0 0 1 1.4 0l.934.6a1.3 1.3 0 0 0 1.4 0l.933-.6A1.3 1.3 0 0 1 19 2a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1 1.3 1.3 0 0 1-.7-.2l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.934.6a1.3 1.3 0 0 1-1.4 0l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-1.4 0l-.934-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-.7.2 1 1 0 0 1-1-1z',
        key: 'ycz6yz',
      },
    ],
    ['path', { d: 'M8 11h5a2 2 0 0 0 0-4h-3v10', key: 'agnv0r' }],
    ['path', { d: 'M8 15h5', key: 'vxg57a' }],
  ],
  'receipt-swiss-franc': [
    ['path', { d: 'M10 11h4', key: '1i0mka' }],
    ['path', { d: 'M10 17V7h5', key: 'k7jq18' }],
    [
      'path',
      {
        d: 'M4 3a1 1 0 0 1 1-1 1.3 1.3 0 0 1 .7.2l.933.6a1.3 1.3 0 0 0 1.4 0l.934-.6a1.3 1.3 0 0 1 1.4 0l.933.6a1.3 1.3 0 0 0 1.4 0l.933-.6a1.3 1.3 0 0 1 1.4 0l.934.6a1.3 1.3 0 0 0 1.4 0l.933-.6A1.3 1.3 0 0 1 19 2a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1 1.3 1.3 0 0 1-.7-.2l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.934.6a1.3 1.3 0 0 1-1.4 0l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-1.4 0l-.934-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-.7.2 1 1 0 0 1-1-1z',
        key: 'ycz6yz',
      },
    ],
    ['path', { d: 'M8 15h5', key: 'vxg57a' }],
  ],
  'receipt-text': [
    ['path', { d: 'M13 16H8', key: 'wsln4y' }],
    ['path', { d: 'M14 8H8', key: '1l3xfs' }],
    ['path', { d: 'M16 12H8', key: '1fr5h0' }],
    [
      'path',
      {
        d: 'M4 3a1 1 0 0 1 1-1 1.3 1.3 0 0 1 .7.2l.933.6a1.3 1.3 0 0 0 1.4 0l.934-.6a1.3 1.3 0 0 1 1.4 0l.933.6a1.3 1.3 0 0 0 1.4 0l.933-.6a1.3 1.3 0 0 1 1.4 0l.934.6a1.3 1.3 0 0 0 1.4 0l.933-.6A1.3 1.3 0 0 1 19 2a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1 1.3 1.3 0 0 1-.7-.2l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.934.6a1.3 1.3 0 0 1-1.4 0l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-1.4 0l-.934-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-.7.2 1 1 0 0 1-1-1z',
        key: 'ycz6yz',
      },
    ],
  ],
  'receipt-turkish-lira': [
    ['path', { d: 'M10 7v10a5 5 0 0 0 5-5', key: '1blmz7' }],
    ['path', { d: 'm14 8-6 3', key: '2tb98i' }],
    [
      'path',
      {
        d: 'M4 3a1 1 0 0 1 1-1 1.3 1.3 0 0 1 .7.2l.933.6a1.3 1.3 0 0 0 1.4 0l.934-.6a1.3 1.3 0 0 1 1.4 0l.933.6a1.3 1.3 0 0 0 1.4 0l.933-.6a1.3 1.3 0 0 1 1.4 0l.934.6a1.3 1.3 0 0 0 1.4 0l.933-.6A1.3 1.3 0 0 1 19 2a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1 1.3 1.3 0 0 1-.7-.2l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.934.6a1.3 1.3 0 0 1-1.4 0l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-1.4 0l-.934-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-.7.2 1 1 0 0 1-1-1z',
        key: 'ycz6yz',
      },
    ],
  ],
  receipt: [
    ['path', { d: 'M12 17V7', key: 'pyj7ub' }],
    ['path', { d: 'M16 8h-6a2 2 0 0 0 0 4h4a2 2 0 0 1 0 4H8', key: '1elt7d' }],
    [
      'path',
      {
        d: 'M4 3a1 1 0 0 1 1-1 1.3 1.3 0 0 1 .7.2l.933.6a1.3 1.3 0 0 0 1.4 0l.934-.6a1.3 1.3 0 0 1 1.4 0l.933.6a1.3 1.3 0 0 0 1.4 0l.933-.6a1.3 1.3 0 0 1 1.4 0l.934.6a1.3 1.3 0 0 0 1.4 0l.933-.6A1.3 1.3 0 0 1 19 2a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1 1.3 1.3 0 0 1-.7-.2l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.934.6a1.3 1.3 0 0 1-1.4 0l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-1.4 0l-.934-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-.7.2 1 1 0 0 1-1-1z',
        key: 'ycz6yz',
      },
    ],
  ],
  'rectangle-circle': [
    ['path', { d: 'M14 4v16H3a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z', key: '1m5n7q' }],
    ['circle', { cx: '14', cy: '12', r: '8', key: '1pag6k' }],
  ],
  'rectangle-ellipsis': [
    ['rect', { width: '20', height: '12', x: '2', y: '6', rx: '2', key: '9lu3g6' }],
    ['path', { d: 'M12 12h.01', key: '1mp3jc' }],
    ['path', { d: 'M17 12h.01', key: '1m0b6t' }],
    ['path', { d: 'M7 12h.01', key: 'eqddd0' }],
  ],
  'rectangle-goggles': [
    [
      'path',
      {
        d: 'M20 6a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-4a2 2 0 0 1-1.6-.8l-1.6-2.13a1 1 0 0 0-1.6 0L9.6 17.2A2 2 0 0 1 8 18H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z',
        key: 'd5y1f',
      },
    ],
  ],
  'rectangle-horizontal-play': [
    [
      'path',
      {
        d: 'M15.033 11.44a.65.65 0 0 1 0 1.12l-4.065 2.352a.65.65 0 0 1-.968-.56V9.648a.65.65 0 0 1 .967-.56z',
        key: '3x44ho',
      },
    ],
    ['rect', { x: '2', y: '5', width: '20', height: '14', rx: '2', key: 'qneu4z' }],
  ],
  'rectangle-horizontal-plus': [
    ['path', { d: 'M12 9v6', key: '199k2o' }],
    ['path', { d: 'M9 12h6', key: '1c52cq' }],
    ['rect', { x: '2', y: '5', width: '20', height: '14', rx: '2', key: 'qneu4z' }],
  ],
  'rectangle-horizontal': [['rect', { x: '2', y: '5', width: '20', height: '14', rx: '2', key: 'qneu4z' }]],
  'rectangle-vertical-arrow-down': [
    ['rect', { width: '14', height: '20', x: '5', y: '2', rx: '2', ry: '2', key: '1yt0o3' }],
    ['path', { d: 'M12 15V9', key: '8c7uyn' }],
    ['path', { d: 'm15 12-3 3-3-3', key: '2s42wt' }],
  ],
  'rectangle-vertical': [['rect', { width: '14', height: '20', x: '5', y: '2', rx: '2', key: '1uq1d7' }]],
  recycle: [
    ['path', { d: 'M7 19H4.815a1.83 1.83 0 0 1-1.57-.881 1.79 1.79 0 0 1-.004-1.784L7.196 9.5', key: 'zcn2sy' }],
    ['path', { d: 'M11 19h8.203a1.83 1.83 0 0 0 1.556-.89 1.78 1.78 0 0 0 0-1.775l-1.226-2.12', key: '1bub6h' }],
    ['path', { d: 'm14 16-3 3 3 3', key: 'f6jyew' }],
    ['path', { d: 'M8.293 13.596 7.196 9.5 3.1 10.598', key: 'wf1obh' }],
    [
      'path',
      { d: 'm9.344 5.811 1.093-1.892A1.83 1.83 0 0 1 11.985 3a1.78 1.78 0 0 1 1.546.888l3.943 6.843', key: 'scq623' },
    ],
    ['path', { d: 'm13.378 9.633 4.096 1.098 1.097-4.096', key: '1oe83g' }],
  ],
  'redo-2': [
    ['path', { d: 'm15 14 5-5-5-5', key: '12vg1m' }],
    ['path', { d: 'M20 9H9.5A5.5 5.5 0 0 0 4 14.5 5.5 5.5 0 0 0 9.5 20H13', key: '130331' }],
  ],
  'redo-dot': [
    ['circle', { cx: '12', cy: '17', r: '1', key: '1ixnty' }],
    ['path', { d: 'M21 7v6h-6', key: '3ptur4' }],
    ['path', { d: 'M3 17a9 9 0 0 1 9-9 9 9 0 0 1 6 2.3l3 2.7', key: '1kgawr' }],
  ],
  redo: [
    ['path', { d: 'M21 7v6h-6', key: '3ptur4' }],
    ['path', { d: 'M3 17a9 9 0 0 1 9-9 9 9 0 0 1 6 2.3l3 2.7', key: '1kgawr' }],
  ],
  'refresh-ccw-dot': [
    ['path', { d: 'M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8', key: '14sxne' }],
    ['path', { d: 'M3 3v5h5', key: '1xhq8a' }],
    ['path', { d: 'M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16', key: '1hlbsb' }],
    ['path', { d: 'M16 16h5v5', key: 'ccwih5' }],
    ['circle', { cx: '12', cy: '12', r: '1', key: '41hilf' }],
  ],
  'refresh-ccw': [
    ['path', { d: 'M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8', key: '14sxne' }],
    ['path', { d: 'M3 3v5h5', key: '1xhq8a' }],
    ['path', { d: 'M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16', key: '1hlbsb' }],
    ['path', { d: 'M16 16h5v5', key: 'ccwih5' }],
  ],
  'refresh-cw-off': [
    ['path', { d: 'm21 8-2.26-2.26A9.75 9.75 0 0 0 12 3c-1 0-1.97.16-2.87.47', key: 'bhh9gk' }],
    ['path', { d: 'M8 16H3v5', key: '1cv678' }],
    ['path', { d: 'M3 12c0-2.49 1-4.74 2.64-6.36', key: '1440bx' }],
    ['path', { d: 'm3 16 2.26 2.26A9.75 9.75 0 0 0 12 21c2.49 0 4.74-1 6.36-2.64', key: '19q130' }],
    ['path', { d: 'M21 12c0 1-.16 1.97-.47 2.87', key: '4w8emr' }],
    ['path', { d: 'M21 3v5h-5', key: '1q7to0' }],
    ['path', { d: 'M22 22 2 2', key: '1r8tn9' }],
  ],
  'refresh-cw': [
    ['path', { d: 'M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8', key: 'v9h5vc' }],
    ['path', { d: 'M21 3v5h-5', key: '1q7to0' }],
    ['path', { d: 'M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16', key: '3uifl3' }],
    ['path', { d: 'M8 16H3v5', key: '1cv678' }],
  ],
  refrigerator: [
    ['path', { d: 'M5 6a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2z', key: 'tmg1x8' }],
    ['path', { d: 'M5 10h14', key: 'elsbfy' }],
    ['path', { d: 'M15 7v6', key: '1nx30x' }],
  ],
  regex: [
    ['path', { d: 'M17 3v10', key: '15fgeh' }],
    ['path', { d: 'm12.67 5.5 8.66 5', key: '1gpheq' }],
    ['path', { d: 'm12.67 10.5 8.66-5', key: '1dkfa6' }],
    ['path', { d: 'M9 17a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v2a2 2 0 0 0 2 2h2a2 2 0 0 0 2-2z', key: 'ja5sk1' }],
  ],
  'remove-formatting': [
    ['path', { d: 'M4 7V4h16v3', key: '9msm58' }],
    ['path', { d: 'M5 20h6', key: '1h6pxn' }],
    ['path', { d: 'M13 4 8 20', key: 'kqq6aj' }],
    ['path', { d: 'm15 15 5 5', key: 'me55sn' }],
    ['path', { d: 'm20 15-5 5', key: '11p7ol' }],
  ],
  'repeat-1': [
    ['path', { d: 'm17 2 4 4-4 4', key: 'nntrym' }],
    ['path', { d: 'M3 11v-1a4 4 0 0 1 4-4h14', key: '84bu3i' }],
    ['path', { d: 'm7 22-4-4 4-4', key: '1wqhfi' }],
    ['path', { d: 'M21 13v1a4 4 0 0 1-4 4H3', key: '1rx37r' }],
    ['path', { d: 'M11 10h1v4', key: '70cz1p' }],
  ],
  'repeat-2': [
    ['path', { d: 'm2 9 3-3 3 3', key: '1ltn5i' }],
    ['path', { d: 'M13 18H7a2 2 0 0 1-2-2V6', key: '1r6tfw' }],
    ['path', { d: 'm22 15-3 3-3-3', key: '4rnwn2' }],
    ['path', { d: 'M11 6h6a2 2 0 0 1 2 2v10', key: '2f72bc' }],
  ],
  'repeat-off': [
    ['path', { d: 'M11.656 6H21l-4-4', key: 'w9pozh' }],
    ['path', { d: 'M17.898 17.898A4 4 0 0 1 17 18H3l4-4', key: '156mfe' }],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
    ['path', { d: 'M21 13v1a4 4 0 0 1-.171 1.159', key: '2p1713' }],
    ['path', { d: 'm21 6-4 4', key: 'p7opkf' }],
    ['path', { d: 'M3 11v-1a4 4 0 0 1 3.102-3.898', key: '8cius9' }],
    ['path', { d: 'm7 22-4-4', key: '1kl3a3' }],
  ],
  repeat: [
    ['path', { d: 'm17 2 4 4-4 4', key: 'nntrym' }],
    ['path', { d: 'M3 11v-1a4 4 0 0 1 4-4h14', key: '84bu3i' }],
    ['path', { d: 'm7 22-4-4 4-4', key: '1wqhfi' }],
    ['path', { d: 'M21 13v1a4 4 0 0 1-4 4H3', key: '1rx37r' }],
  ],
  'replace-all': [
    ['path', { d: 'M14 14a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1', key: 'zg1ipl' }],
    ['path', { d: 'M14 4a1 1 0 0 1 1-1', key: 'dhj8ez' }],
    ['path', { d: 'M15 10a1 1 0 0 1-1-1', key: '1mnyi5' }],
    ['path', { d: 'M19 14a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1', key: 'txt6k4' }],
    ['path', { d: 'M21 4a1 1 0 0 0-1-1', key: 'sfs9ap' }],
    ['path', { d: 'M21 9a1 1 0 0 1-1 1', key: 'mp6qeo' }],
    ['path', { d: 'm3 7 3 3 3-3', key: 'x25e72' }],
    ['path', { d: 'M6 10V5a2 2 0 0 1 2-2h2', key: '15xut4' }],
    ['rect', { x: '3', y: '14', width: '7', height: '7', rx: '1', key: '1bkyp8' }],
  ],
  replace: [
    ['path', { d: 'M14 4a1 1 0 0 1 1-1', key: 'dhj8ez' }],
    ['path', { d: 'M15 10a1 1 0 0 1-1-1', key: '1mnyi5' }],
    ['path', { d: 'M21 4a1 1 0 0 0-1-1', key: 'sfs9ap' }],
    ['path', { d: 'M21 9a1 1 0 0 1-1 1', key: 'mp6qeo' }],
    ['path', { d: 'm3 7 3 3 3-3', key: 'x25e72' }],
    ['path', { d: 'M6 10V5a2 2 0 0 1 2-2h2', key: '15xut4' }],
    ['rect', { x: '3', y: '14', width: '7', height: '7', rx: '1', key: '1bkyp8' }],
  ],
  'reply-all': [
    ['path', { d: 'm12 17-5-5 5-5', key: '1s3y5u' }],
    ['path', { d: 'M22 18v-2a4 4 0 0 0-4-4H7', key: '1fcyog' }],
    ['path', { d: 'm7 17-5-5 5-5', key: '1ed8i2' }],
  ],
  reply: [
    ['path', { d: 'M20 18v-2a4 4 0 0 0-4-4H4', key: '5vmcpk' }],
    ['path', { d: 'm9 17-5-5 5-5', key: 'nvlc11' }],
  ],
  rewind: [
    ['path', { d: 'M12 6a2 2 0 0 0-3.414-1.414l-6 6a2 2 0 0 0 0 2.828l6 6A2 2 0 0 0 12 18z', key: '2a1g8i' }],
    ['path', { d: 'M22 6a2 2 0 0 0-3.414-1.414l-6 6a2 2 0 0 0 0 2.828l6 6A2 2 0 0 0 22 18z', key: 'rg3s36' }],
  ],
  ribbon: [
    ['path', { d: 'M12 11.22C11 9.997 10 9 10 8a2 2 0 0 1 4 0c0 1-.998 2.002-2.01 3.22', key: '1rnhq3' }],
    ['path', { d: 'm12 18 2.57-3.5', key: '116vt7' }],
    ['path', { d: 'M6.243 9.016a7 7 0 0 1 11.507-.009', key: '10dq0b' }],
    ['path', { d: 'M9.35 14.53 12 11.22', key: 'tdsyp2' }],
    [
      'path',
      {
        d: 'M9.35 14.53C7.728 12.246 6 10.221 6 7a6 5 0 0 1 12 0c-.005 3.22-1.778 5.235-3.43 7.5l3.557 4.527a1 1 0 0 1-.203 1.43l-1.894 1.36a1 1 0 0 1-1.384-.215L12 18l-2.679 3.593a1 1 0 0 1-1.39.213l-1.865-1.353a1 1 0 0 1-.203-1.422z',
        key: 'nmifey',
      },
    ],
  ],
  road: [
    ['path', { d: 'M12 17v4', key: '1riwvh' }],
    ['path', { d: 'M12 5V3', key: 'vd5es' }],
    ['path', { d: 'M12 9v3', key: 'qyerrc' }],
    [
      'path',
      {
        d: 'M2.077 18.449A2 2 0 0 0 4 21h16a2 2 0 0 0 1.924-2.55l-4-14A2 2 0 0 0 16 3H8a2 2 0 0 0-1.924 1.45z',
        key: '1cuxct',
      },
    ],
  ],
  'robot-arm': [
    ['path', { d: 'M12 21 7.5 8.322', key: '18d2q3' }],
    ['path', { d: 'm14 7 1.75-3.767a.5.5 0 0 1 .662-.172L20 5.005', key: '1ui6cx' }],
    ['path', { d: 'm20 8.998-3.588 1.944a.5.5 0 0 1-.662-.172L14 7H8', key: 'mfi17k' }],
    ['path', { d: 'M3.486 21h10', key: 'd8eyu2' }],
    ['path', { d: 'M5 21V8.732', key: 'uljm3b' }],
    ['circle', { cx: '6', cy: '7', r: '2', key: '11yjtp' }],
  ],
  'robot-vacuum': [
    ['path', { d: 'M11 17h2', key: '12w5me' }],
    ['path', { d: 'M12 12h.01', key: '1mp3jc' }],
    ['path', { d: 'M17 12a5 5 0 0 0-10 0', key: 'zw6e2n' }],
    ['path', { d: 'M19 2v2.8', key: '5fivdr' }],
    ['path', { d: 'M2 5h2.8', key: '1hq9iq' }],
    ['path', { d: 'M22 5h-2.8', key: '1w5mcv' }],
    ['path', { d: 'M5 2v2.8', key: '1aozhq' }],
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
  ],
  rocket: [
    ['path', { d: 'M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5', key: 'qeys4' }],
    [
      'path',
      { d: 'M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09', key: 'u4xsad' },
    ],
    [
      'path',
      { d: 'M9 12a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.4 22.4 0 0 1-4 2z', key: '676m9' },
    ],
    ['path', { d: 'M9 12H4s.55-3.03 2-4c1.62-1.08 5 .05 5 .05', key: '92ym6u' }],
  ],
  'rocking-chair': [
    ['path', { d: 'm15 13 3.708 7.416', key: '1edxn9' }],
    ['path', { d: 'M3 19a15 15 0 0 0 18 0', key: 'd0d1c4' }],
    ['path', { d: 'm3 2 3.21 9.633A2 2 0 0 0 8.109 13H18', key: 'tpa4et' }],
    ['path', { d: 'm9 13-3.708 7.416', key: '1oplxx' }],
  ],
  'roller-coaster': [
    ['path', { d: 'M6 19V5', key: '1r845m' }],
    ['path', { d: 'M10 19V6.8', key: '9j2tfs' }],
    ['path', { d: 'M14 19v-7.8', key: '10s8qv' }],
    ['path', { d: 'M18 5v4', key: '1tajlv' }],
    ['path', { d: 'M18 19v-6', key: 'ielfq3' }],
    ['path', { d: 'M22 19V9', key: '158nzp' }],
    ['path', { d: 'M2 19V9a4 4 0 0 1 4-4c2 0 4 1.33 6 4s4 4 6 4a4 4 0 1 0-3-6.65', key: '1930oh' }],
  ],
  rose: [
    ['path', { d: 'M17 10h-1a4 4 0 1 1 4-4v.534', key: '7qf5zm' }],
    ['path', { d: 'M17 6h1a4 4 0 0 1 1.42 7.74l-2.29.87a6 6 0 0 1-5.339-10.68l2.069-1.31', key: '1et29u' }],
    [
      'path',
      { d: 'M4.5 17c2.8-.5 4.4 0 5.5.8s1.8 2.2 2.3 3.7c-2 .4-3.5.4-4.8-.3-1.2-.6-2.3-1.9-3-4.2', key: 'kiv2lz' },
    ],
    ['path', { d: 'M9.77 12C4 15 2 22 2 22', key: 'h28rw0' }],
    ['circle', { cx: '17', cy: '8', r: '2', key: '1330xn' }],
  ],
  'rotate-3d': [
    ['path', { d: 'm15.194 13.707 3.814 1.86-1.86 3.814', key: '16shm9' }],
    ['path', { d: 'M16.472 7.528A5 10 0 1 0 13 21.798', key: '1xqyq4' }],
    ['path', { d: 'M21.798 11A10 5 0 1 0 19 15.57', key: '1woi2v' }],
  ],
  'rotate-ccw-clock': [
    ['path', { d: 'M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8', key: '1357e3' }],
    ['path', { d: 'M3 3v5h5', key: '1xhq8a' }],
    ['path', { d: 'M12 7v5l4 2', key: '1fdv2h' }],
  ],
  'rotate-ccw-key': [
    ['path', { d: 'M12 7v6', key: 'lw1j43' }],
    ['path', { d: 'M12 9h2', key: '1lpap9' }],
    ['path', { d: 'M3 12a9 9 0 1 0 9-9 9.74 9.74 0 0 0-6.74 2.74L3 8', key: 'g2jlw' }],
    ['path', { d: 'M3 3v5h5', key: '1xhq8a' }],
    ['circle', { cx: '12', cy: '15', r: '2', key: '1vpstw' }],
  ],
  'rotate-ccw-square': [
    ['path', { d: 'M20 9V7a2 2 0 0 0-2-2h-6', key: '19z8uc' }],
    ['path', { d: 'm15 2-3 3 3 3', key: '177bxs' }],
    ['path', { d: 'M20 13v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h2', key: 'd36hnl' }],
  ],
  'rotate-ccw': [
    ['path', { d: 'M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8', key: '1357e3' }],
    ['path', { d: 'M3 3v5h5', key: '1xhq8a' }],
  ],
  'rotate-cw-clock': [
    ['path', { d: 'M12 7v5l4 2', key: '1fdv2h' }],
    ['path', { d: 'M16 8h5V3', key: '1fyz0c' }],
    ['path', { d: 'm21 8-2.3-2.3A9.7 9.7 0 0 0 12 3a9 9 0 1 0 9 9', key: '1v9ix2' }],
  ],
  'rotate-cw-fading-clock': [
    ['path', { d: 'M12 3a9.75 9.75 0 0 1 6.74 2.74', key: '1k3kxf' }],
    ['path', { d: 'M18.74 5.74 21 8', key: '1eb40o' }],
    ['path', { d: 'M21 8V3', key: '1et280' }],
    ['path', { d: 'M7.5 19.794c-6-3.464-6-12.124 0-15.588', key: '19r0lp' }],
    ['path', { d: 'M7.5 4.206A9 9 0 0 1 12 3', key: 's8r11' }],
    ['path', { d: 'M12 7v5l4 2', key: '1fdv2h' }],
    ['path', { d: 'M14 20.775A9 9 0 0 1 12 21', key: '184rgu' }],
    ['path', { d: 'M19 17.656a9 9 0 0 1-1.5 1.456', key: '7qgp6l' }],
    ['path', { d: 'M21 12a9 9 0 0 1-.228 2', key: '1h378y' }],
    ['path', { d: 'M21 8h-5', key: 'k0yzmk' }],
  ],
  'rotate-cw-square': [
    ['path', { d: 'M12 5H6a2 2 0 0 0-2 2v3', key: 'l96uqu' }],
    ['path', { d: 'm9 8 3-3-3-3', key: '1gzgc3' }],
    ['path', { d: 'M4 14v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2', key: '1w2k5h' }],
  ],
  'rotate-cw': [
    ['path', { d: 'M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8', key: '1p45f6' }],
    ['path', { d: 'M21 3v5h-5', key: '1q7to0' }],
  ],
  'route-arrow-right': [
    ['path', { d: 'm18 22 3-3-3-3', key: '14hia9' }],
    ['path', { d: 'M9 5h8.5a1 1 0 0 1 0 7h-11a1 1 0 0 0 0 7H21', key: '17477t' }],
    ['circle', { cx: '6', cy: '5', r: '3', key: '151irh' }],
  ],
  'route-off': [
    ['circle', { cx: '6', cy: '19', r: '3', key: '1kj8tv' }],
    ['path', { d: 'M9 19h8.5c.4 0 .9-.1 1.3-.2', key: '1effex' }],
    ['path', { d: 'M5.2 5.2A3.5 3.53 0 0 0 6.5 12H12', key: 'k9y2ds' }],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
    ['path', { d: 'M21 15.3a3.5 3.5 0 0 0-3.3-3.3', key: '11nlu2' }],
    ['path', { d: 'M15 5h-4.3', key: '6537je' }],
    ['circle', { cx: '18', cy: '5', r: '3', key: 'gq8acd' }],
  ],
  route: [
    ['path', { d: 'M9 5h8.5a1 1 0 0 1 0 7h-11a1 1 0 0 0 0 7H15', key: '1f0jh4' }],
    ['circle', { cx: '18', cy: '19', r: '3', key: '1xt0gg' }],
    ['circle', { cx: '6', cy: '5', r: '3', key: '151irh' }],
  ],
  router: [
    ['rect', { width: '20', height: '8', x: '2', y: '14', rx: '2', key: 'w68u3i' }],
    ['path', { d: 'M6.01 18H6', key: '19vcac' }],
    ['path', { d: 'M10.01 18H10', key: 'uamcmx' }],
    ['path', { d: 'M15 10v4', key: 'qjz1xs' }],
    ['path', { d: 'M17.84 7.17a4 4 0 0 0-5.66 0', key: '1rif40' }],
    ['path', { d: 'M20.66 4.34a8 8 0 0 0-11.31 0', key: '6a5xfq' }],
  ],
  'rows-2-plus-bottom': [
    ['path', { d: 'M12 22v-6', key: '6o8u61' }],
    ['path', { d: 'M18.464 21H19a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h.535', key: '17sz85' }],
    ['path', { d: 'M21 12H3', key: '2avoz0' }],
    ['path', { d: 'M9 19h6', key: '456am0' }],
  ],
  'rows-2-plus-top': [
    ['path', { d: 'M12 2v6', key: 'fhb6o6' }],
    ['path', { d: 'M18.464 3H19a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h.535', key: '134qdy' }],
    ['path', { d: 'M21 12H3', key: '2avoz0' }],
    ['path', { d: 'M9 5h6', key: '1tsh69' }],
  ],
  'rows-2': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['path', { d: 'M3 12h18', key: '1i2n21' }],
  ],
  'rows-3': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['path', { d: 'M21 9H3', key: '1338ky' }],
    ['path', { d: 'M21 15H3', key: '9uk58r' }],
  ],
  'rows-4': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['path', { d: 'M21 7.5H3', key: '1hm9pq' }],
    ['path', { d: 'M21 12H3', key: '2avoz0' }],
    ['path', { d: 'M21 16.5H3', key: 'n7jzkj' }],
  ],
  rss: [
    ['path', { d: 'M4 11a9 9 0 0 1 9 9', key: 'pv89mb' }],
    ['path', { d: 'M4 4a16 16 0 0 1 16 16', key: 'k0647b' }],
    ['circle', { cx: '5', cy: '19', r: '1', key: 'bfqh0e' }],
  ],
  'rugby-ball': [
    [
      'path',
      {
        d: 'M15.34 2.138A15 15 0 0 0 2.138 15.34c-.357 2.94.004 4.919.805 5.717.798.8 2.778 1.162 5.718.805A15 15 0 0 0 21.862 8.661c.357-2.94-.004-4.92-.805-5.718-.798-.8-2.778-1.162-5.717-.805',
        key: 'oyykor',
      },
    ],
    ['path', { d: 'm10 10 4 4', key: '1twawc' }],
    ['path', { d: 'm13 7 4 4', key: '17f0qu' }],
    ['path', { d: 'M17 7 7 17', key: '15tmo1' }],
    ['path', { d: 'm7 13 4 4', key: 'ir98si' }],
  ],
  'ruler-dimension-line': [
    ['path', { d: 'M10 15v-3', key: '1pjskw' }],
    ['path', { d: 'M14 15v-3', key: '1o1mqj' }],
    ['path', { d: 'M18 15v-3', key: 'cws6he' }],
    ['path', { d: 'M2 8V4', key: '3jv1jz' }],
    ['path', { d: 'M22 6H2', key: '1iqbfk' }],
    ['path', { d: 'M22 8V4', key: '16f4ou' }],
    ['path', { d: 'M6 15v-3', key: '1ij1qe' }],
    ['rect', { x: '2', y: '12', width: '20', height: '8', rx: '2', key: '1tqiko' }],
  ],
  ruler: [
    [
      'path',
      {
        d: 'M21.3 15.3a2.4 2.4 0 0 1 0 3.4l-2.6 2.6a2.4 2.4 0 0 1-3.4 0L2.7 8.7a2.41 2.41 0 0 1 0-3.4l2.6-2.6a2.41 2.41 0 0 1 3.4 0Z',
        key: 'icamh8',
      },
    ],
    ['path', { d: 'm14.5 12.5 2-2', key: 'inckbg' }],
    ['path', { d: 'm11.5 9.5 2-2', key: 'fmmyf7' }],
    ['path', { d: 'm8.5 6.5 2-2', key: 'vc6u1g' }],
    ['path', { d: 'm17.5 15.5 2-2', key: 'wo5hmg' }],
  ],
  'russian-ruble': [
    ['path', { d: 'M4 16h6', key: 'm3hhay' }],
    ['path', { d: 'M7 20V5a1 1 0 0 1 1-1h6a4 4 0 0 1 0 8H4', key: '2wewti' }],
  ],
  sailboat: [
    ['path', { d: 'M10 2v15', key: '1qf71f' }],
    ['path', { d: 'M7 22a4 4 0 0 1-4-4 1 1 0 0 1 1-1h16a1 1 0 0 1 1 1 4 4 0 0 1-4 4z', key: '1pxcvx' }],
    [
      'path',
      { d: 'M9.159 2.46a1 1 0 0 1 1.521-.193l9.977 8.98A1 1 0 0 1 20 13H4a1 1 0 0 1-.824-1.567z', key: '5oog16' },
    ],
  ],
  salad: [
    [
      'path',
      {
        d: 'M19.496 12a2.5 2.5 0 0 0 .399-2.214A2 2 0 0 0 20.32 6.5 2 2 0 0 0 19 3a2 2 0 0 0-1.5.68 2 2 0 0 0-3.287.424 2.5 2.5 0 0 0-3.189 2.06A3 3 0 0 0 12 12l4-4',
        key: 'bqukdw',
      },
    ],
    ['path', { d: 'M4 12a1 1 0 0 0-.99 1.133A9 9 0 0 0 12 21a9 9 0 0 0 8.99-7.867A1 1 0 0 0 20 12z', key: 'rqve5' }],
    ['path', { d: 'M7 21h10', key: '1b0cd5' }],
    ['path', { d: 'M9.85 6.907A3.5 3.5 0 0 0 5.05 12', key: '11land' }],
  ],
  sandwich: [
    ['path', { d: 'm2.37 11.223 8.372-6.777a2 2 0 0 1 2.516 0l8.371 6.777', key: 'f1wd0e' }],
    ['path', { d: 'M21 15a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1h-5.25', key: '1pfu07' }],
    ['path', { d: 'M3 15a1 1 0 0 0-1 1v2a1 1 0 0 0 1 1h9', key: '1oq9qw' }],
    ['path', { d: 'm6.67 15 6.13 4.6a2 2 0 0 0 2.8-.4l3.15-4.2', key: '1fnwu5' }],
    ['rect', { width: '20', height: '4', x: '2', y: '11', rx: '1', key: 'itshg' }],
  ],
  'satellite-dish': [
    ['path', { d: 'M18 12a6 6 0 0 0-6-6', key: 'myztjg' }],
    [
      'path',
      {
        d: 'M2.824 10.459a8 8 0 0 0 10.717 10.717c.558-.276.623-1.012.183-1.452l-9.448-9.448c-.44-.44-1.176-.375-1.452.183',
        key: '1ns7xw',
      },
    ],
    ['path', { d: 'M22 12A10 10 0 0 0 12 2', key: '8q7el0' }],
    ['path', { d: 'm9 15 4-4', key: '1tjxz5' }],
  ],
  satellite: [
    [
      'path',
      {
        d: 'm13.5 6.5-3.148-3.148a1.205 1.205 0 0 0-1.704 0L6.352 5.648a1.205 1.205 0 0 0 0 1.704L9.5 10.5',
        key: 'dzhfyz',
      },
    ],
    ['path', { d: 'M16.5 7.5 19 5', key: '1ltcjm' }],
    [
      'path',
      {
        d: 'm17.5 10.5 3.148 3.148a1.205 1.205 0 0 1 0 1.704l-2.296 2.296a1.205 1.205 0 0 1-1.704 0L13.5 14.5',
        key: 'nfoymv',
      },
    ],
    ['path', { d: 'M9 21a6 6 0 0 0-6-6', key: '1iajcf' }],
    [
      'path',
      {
        d: 'M9.352 10.648a1.205 1.205 0 0 0 0 1.704l2.296 2.296a1.205 1.205 0 0 0 1.704 0l4.296-4.296a1.205 1.205 0 0 0 0-1.704l-2.296-2.296a1.205 1.205 0 0 0-1.704 0z',
        key: 'nv9zqy',
      },
    ],
  ],
  'saudi-riyal': [
    ['path', { d: 'M10 2.977v13.19a2 2 0 0 1-1.23 1.846L4 19.999', key: '15ctq2' }],
    ['path', { d: 'M14 4v9.523a1 1 0 0 0 1.371.928L19 13', key: '1rmvrw' }],
    ['path', { d: 'm19 18-5 2', key: '1vcw15' }],
    ['path', { d: 'M19 8 4 14', key: 't5tnti' }],
  ],
  'save-all': [
    ['path', { d: 'M10 2v3a1 1 0 0 0 1 1h5', key: '1xspal' }],
    ['path', { d: 'M18 18v-6a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v6', key: '1ra60u' }],
    ['path', { d: 'M18 22H4a2 2 0 0 1-2-2V6', key: 'pblm9e' }],
    [
      'path',
      {
        d: 'M8 18a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9.172a2 2 0 0 1 1.414.586l2.828 2.828A2 2 0 0 1 22 6.828V16a2 2 0 0 1-2.01 2z',
        key: '1yve0x',
      },
    ],
  ],
  'save-check': [
    [
      'path',
      {
        d: 'M12.5 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h10.2a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4v4.35',
        key: '6jbevg',
      },
    ],
    ['path', { d: 'm16 19 2 2 4-4', key: '1b14m6' }],
    ['path', { d: 'M17 15.13V14a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7', key: '1bzeol' }],
    ['path', { d: 'M7 3v4a1 1 0 0 0 1 1h7', key: 't51u73' }],
  ],
  'save-off': [
    ['path', { d: 'M13 13H8a1 1 0 0 0-1 1v7', key: 'h8g396' }],
    ['path', { d: 'M14 8h1', key: '1lfen6' }],
    ['path', { d: 'M17 21v-4', key: '1yknxs' }],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
    ['path', { d: 'M20.41 20.41A2 2 0 0 1 19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 .59-1.41', key: '1t4vdl' }],
    ['path', { d: 'M9 3h6.2a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V15', key: '24cby9' }],
  ],
  'save-pen': [
    ['path', { d: 'M13.33 13H8a1 1 0 0 0-1 1v7', key: '1hs3hk' }],
    [
      'path',
      {
        d: 'M14.363 17.634a2 2 0 0 0-.506.854l-.837 2.87a.5.5 0 0 0 .62.62l2.87-.837a2 2 0 0 0 .854-.506l4.013-4.009a1 1 0 1 0-3.004-3.004z',
        key: 'fkpkg2',
      },
    ],
    ['path', { d: 'M7 3v4a1 1 0 0 0 1 1h7', key: 't51u73' }],
    [
      'path',
      { d: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h10.2a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4v.3', key: '3pu9v0' },
    ],
  ],
  'save-plus': [
    [
      'path',
      { d: 'M12.5 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h10.2a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V12', key: 'bhibzn' },
    ],
    ['path', { d: 'M16 13H8a1 1 0 0 0-1 1v7', key: '164ge7' }],
    ['path', { d: 'M19 22v-6', key: 'qhmiwi' }],
    ['path', { d: 'M22 19h-6', key: 'vcuq98' }],
    ['path', { d: 'M7 3v4a1 1 0 0 0 1 1h7', key: 't51u73' }],
  ],
  save: [
    [
      'path',
      {
        d: 'M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z',
        key: '1c8476',
      },
    ],
    ['path', { d: 'M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7', key: '1ydtos' }],
    ['path', { d: 'M7 3v4a1 1 0 0 0 1 1h7', key: 't51u73' }],
  ],
  'scale-3d': [
    ['path', { d: 'M5 7v11a1 1 0 0 0 1 1h11', key: '13dt1j' }],
    ['path', { d: 'M5.293 18.707 11 13', key: 'ezgbsx' }],
    ['circle', { cx: '19', cy: '19', r: '2', key: '17f5cg' }],
    ['circle', { cx: '5', cy: '5', r: '2', key: '1gwv83' }],
  ],
  scale: [
    ['path', { d: 'M12 3v18', key: '108xh3' }],
    ['path', { d: 'm19 8 3 8a5 5 0 0 1-6 0zV7', key: 'zcdpyk' }],
    ['path', { d: 'M3 7h1a17 17 0 0 0 8-2 17 17 0 0 0 8 2h1', key: '1yorad' }],
    ['path', { d: 'm5 8 3 8a5 5 0 0 1-6 0zV7', key: 'eua70x' }],
    ['path', { d: 'M7 21h10', key: '1b0cd5' }],
  ],
  scaling: [
    ['path', { d: 'M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7', key: '1m0v6g' }],
    ['path', { d: 'M14 15H9v-5', key: 'pi4jk9' }],
    ['path', { d: 'M16 3h5v5', key: '1806ms' }],
    ['path', { d: 'M21 3 9 15', key: '15kdhq' }],
  ],
  'scan-barcode': [
    ['path', { d: 'M3 7V5a2 2 0 0 1 2-2h2', key: 'aa7l1z' }],
    ['path', { d: 'M17 3h2a2 2 0 0 1 2 2v2', key: '4qcy5o' }],
    ['path', { d: 'M21 17v2a2 2 0 0 1-2 2h-2', key: '6vwrx8' }],
    ['path', { d: 'M7 21H5a2 2 0 0 1-2-2v-2', key: 'ioqczr' }],
    ['path', { d: 'M8 7v10', key: '23sfjj' }],
    ['path', { d: 'M12 7v10', key: 'jspqdw' }],
    ['path', { d: 'M17 7v10', key: '578dap' }],
  ],
  'scan-box': [
    ['path', { d: 'M12 12v5.5', key: '1fezw7' }],
    ['path', { d: 'M17 3h2a2 2 0 0 1 2 2v2', key: '4qcy5o' }],
    ['path', { d: 'M21 17v2a2 2 0 0 1-2 2h-2', key: '6vwrx8' }],
    ['path', { d: 'M3 7V5a2 2 0 0 1 2-2h2', key: 'aa7l1z' }],
    ['path', { d: 'M7 21H5a2 2 0 0 1-2-2v-2', key: 'ioqczr' }],
    ['path', { d: 'M7.264 9.252 12 12l4.737-2.748', key: '176tmc' }],
    [
      'path',
      {
        d: 'M7.995 8.514A2 2 0 0 0 7 10.244v3.516a2 2 0 0 0 .996 1.73l3 1.74a2 2 0 0 0 2.008 0l3-1.74A2 2 0 0 0 17 13.76v-3.517a2 2 0 0 0-.995-1.73l-3-1.742a2 2 0 0 0-1.892-.064z',
        key: 'fpcc7l',
      },
    ],
  ],
  'scan-eye': [
    ['path', { d: 'M3 7V5a2 2 0 0 1 2-2h2', key: 'aa7l1z' }],
    ['path', { d: 'M17 3h2a2 2 0 0 1 2 2v2', key: '4qcy5o' }],
    ['path', { d: 'M21 17v2a2 2 0 0 1-2 2h-2', key: '6vwrx8' }],
    ['path', { d: 'M7 21H5a2 2 0 0 1-2-2v-2', key: 'ioqczr' }],
    ['circle', { cx: '12', cy: '12', r: '1', key: '41hilf' }],
    [
      'path',
      {
        d: 'M18.944 12.33a1 1 0 0 0 0-.66 7.5 7.5 0 0 0-13.888 0 1 1 0 0 0 0 .66 7.5 7.5 0 0 0 13.888 0',
        key: '11ak4c',
      },
    ],
  ],
  'scan-face': [
    ['path', { d: 'M3 7V5a2 2 0 0 1 2-2h2', key: 'aa7l1z' }],
    ['path', { d: 'M17 3h2a2 2 0 0 1 2 2v2', key: '4qcy5o' }],
    ['path', { d: 'M21 17v2a2 2 0 0 1-2 2h-2', key: '6vwrx8' }],
    ['path', { d: 'M7 21H5a2 2 0 0 1-2-2v-2', key: 'ioqczr' }],
    ['path', { d: 'M8 14s1.5 2 4 2 4-2 4-2', key: '1y1vjs' }],
    ['path', { d: 'M9 9h.01', key: '1q5me6' }],
    ['path', { d: 'M15 9h.01', key: 'x1ddxp' }],
  ],
  'scan-heart': [
    ['path', { d: 'M17 3h2a2 2 0 0 1 2 2v2', key: '4qcy5o' }],
    ['path', { d: 'M21 17v2a2 2 0 0 1-2 2h-2', key: '6vwrx8' }],
    ['path', { d: 'M3 7V5a2 2 0 0 1 2-2h2', key: 'aa7l1z' }],
    ['path', { d: 'M7 21H5a2 2 0 0 1-2-2v-2', key: 'ioqczr' }],
    [
      'path',
      { d: 'M7.828 13.07A3 3 0 0 1 12 8.764a3 3 0 0 1 4.172 4.306l-3.447 3.62a1 1 0 0 1-1.449 0z', key: '1ak1ef' },
    ],
  ],
  'scan-line': [
    ['path', { d: 'M3 7V5a2 2 0 0 1 2-2h2', key: 'aa7l1z' }],
    ['path', { d: 'M17 3h2a2 2 0 0 1 2 2v2', key: '4qcy5o' }],
    ['path', { d: 'M21 17v2a2 2 0 0 1-2 2h-2', key: '6vwrx8' }],
    ['path', { d: 'M7 21H5a2 2 0 0 1-2-2v-2', key: 'ioqczr' }],
    ['path', { d: 'M7 12h10', key: 'b7w52i' }],
  ],
  'scan-qr-code': [
    ['path', { d: 'M17 12v4a1 1 0 0 1-1 1h-4', key: 'uk4fdo' }],
    ['path', { d: 'M17 3h2a2 2 0 0 1 2 2v2', key: '4qcy5o' }],
    ['path', { d: 'M17 8V7', key: 'q2g9wo' }],
    ['path', { d: 'M21 17v2a2 2 0 0 1-2 2h-2', key: '6vwrx8' }],
    ['path', { d: 'M3 7V5a2 2 0 0 1 2-2h2', key: 'aa7l1z' }],
    ['path', { d: 'M7 17h.01', key: '19xn7k' }],
    ['path', { d: 'M7 21H5a2 2 0 0 1-2-2v-2', key: 'ioqczr' }],
    ['rect', { x: '7', y: '7', width: '5', height: '5', rx: '1', key: 'm9kyts' }],
  ],
  'scan-search': [
    ['path', { d: 'M3 7V5a2 2 0 0 1 2-2h2', key: 'aa7l1z' }],
    ['path', { d: 'M17 3h2a2 2 0 0 1 2 2v2', key: '4qcy5o' }],
    ['path', { d: 'M21 17v2a2 2 0 0 1-2 2h-2', key: '6vwrx8' }],
    ['path', { d: 'M7 21H5a2 2 0 0 1-2-2v-2', key: 'ioqczr' }],
    ['circle', { cx: '12', cy: '12', r: '3', key: '1v7zrd' }],
    ['path', { d: 'm16 16-1.9-1.9', key: '1dq9hf' }],
  ],
  'scan-square': [
    ['path', { d: 'M3 7V5a2 2 0 0 1 2-2h2', key: 'aa7l1z' }],
    ['path', { d: 'M17 3h2a2 2 0 0 1 2 2v2', key: '4qcy5o' }],
    ['path', { d: 'M21 17v2a2 2 0 0 1-2 2h-2', key: '6vwrx8' }],
    ['path', { d: 'M7 21H5a2 2 0 0 1-2-2v-2', key: 'ioqczr' }],
    ['rect', { width: '8', height: '8', x: '8', y: '8', rx: '1', key: '69yp3k' }],
  ],
  'scan-text': [
    ['path', { d: 'M3 7V5a2 2 0 0 1 2-2h2', key: 'aa7l1z' }],
    ['path', { d: 'M17 3h2a2 2 0 0 1 2 2v2', key: '4qcy5o' }],
    ['path', { d: 'M21 17v2a2 2 0 0 1-2 2h-2', key: '6vwrx8' }],
    ['path', { d: 'M7 21H5a2 2 0 0 1-2-2v-2', key: 'ioqczr' }],
    ['path', { d: 'M7 8h8', key: '1jbsf9' }],
    ['path', { d: 'M7 12h10', key: 'b7w52i' }],
    ['path', { d: 'M7 16h6', key: '1vyc9m' }],
  ],
  scan: [
    ['path', { d: 'M3 7V5a2 2 0 0 1 2-2h2', key: 'aa7l1z' }],
    ['path', { d: 'M17 3h2a2 2 0 0 1 2 2v2', key: '4qcy5o' }],
    ['path', { d: 'M21 17v2a2 2 0 0 1-2 2h-2', key: '6vwrx8' }],
    ['path', { d: 'M7 21H5a2 2 0 0 1-2-2v-2', key: 'ioqczr' }],
  ],
  school: [
    ['path', { d: 'M14 21v-3a2 2 0 0 0-4 0v3', key: '1rgiei' }],
    ['path', { d: 'M18 4.933V21', key: 'tjwmp4' }],
    ['path', { d: 'm4 6 7.106-3.79a2 2 0 0 1 1.788 0L20 6', key: 'zywc2d' }],
    [
      'path',
      {
        d: 'm6 11-3.52 2.147a1 1 0 0 0-.48.854V19a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-5a1 1 0 0 0-.48-.853L18 11',
        key: '1d4ql0',
      },
    ],
    ['path', { d: 'M6 4.933V21', key: '1ufz1j' }],
    ['circle', { cx: '12', cy: '9', r: '2', key: '1092wv' }],
  ],
  'scissors-line-dashed': [
    ['path', { d: 'M5.42 9.42 8 12', key: '12pkuq' }],
    ['circle', { cx: '4', cy: '8', r: '2', key: '107mxr' }],
    ['path', { d: 'm14 6-8.58 8.58', key: 'gvzu5l' }],
    ['circle', { cx: '4', cy: '16', r: '2', key: '1ehqvc' }],
    ['path', { d: 'M10.8 14.8 14 18', key: 'ax7m9r' }],
    ['path', { d: 'M16 12h-2', key: '10asgb' }],
    ['path', { d: 'M22 12h-2', key: '14jgyd' }],
  ],
  scissors: [
    ['circle', { cx: '6', cy: '6', r: '3', key: '1lh9wr' }],
    ['path', { d: 'M8.12 8.12 12 12', key: '1alkpv' }],
    ['path', { d: 'M20 4 8.12 15.88', key: 'xgtan2' }],
    ['circle', { cx: '6', cy: '18', r: '3', key: 'fqmcym' }],
    ['path', { d: 'M14.8 14.8 20 20', key: 'ptml3r' }],
  ],
  scooter: [
    ['path', { d: 'M21 4h-3.5l2 11.05', key: '1gktiw' }],
    ['path', { d: 'M6.95 17h5.142c.523 0 .95-.406 1.063-.916a6.5 6.5 0 0 1 5.345-5.009', key: '1bq3u3' }],
    ['circle', { cx: '19.5', cy: '17.5', r: '2.5', key: 'e4zhv9' }],
    ['circle', { cx: '4.5', cy: '17.5', r: '2.5', key: '50vk4p' }],
  ],
  'scratch-blocks': [
    [
      'path',
      {
        d: 'M19 5a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2h-5.586a1 1 0 0 0-.707.293l-1.414 1.414a1 1 0 0 1-.707.293H8.414a1 1 0 0 1-.707-.293l-1.414-1.414A1 1 0 0 0 5.586 20H5a2 2 0 0 1-2-2V5.286c0-.394.11-.785.36-1.09a6 6 0 0 1 9.168-.133C12.996 4.6 13.637 5 14.35 5z',
        key: '1m13d5',
      },
    ],
    [
      'path',
      {
        d: 'M21 12h-7.586a1 1 0 0 0-.707.293l-1.414 1.414a1 1 0 0 1-.707.293H8.414a1 1 0 0 1-.707-.293l-1.414-1.414A1 1 0 0 0 5.586 12H3',
        key: '1d8kzj',
      },
    ],
  ],
  'screen-share-off': [
    ['path', { d: 'M13 3H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-3', key: 'i8wdob' }],
    ['path', { d: 'M8 21h8', key: '1ev6f3' }],
    ['path', { d: 'M12 17v4', key: '1riwvh' }],
    ['path', { d: 'm22 3-5 5', key: '12jva0' }],
    ['path', { d: 'm17 3 5 5', key: 'k36vhe' }],
  ],
  'screen-share': [
    ['path', { d: 'M13 3H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-3', key: 'i8wdob' }],
    ['path', { d: 'M8 21h8', key: '1ev6f3' }],
    ['path', { d: 'M12 17v4', key: '1riwvh' }],
    ['path', { d: 'm17 8 5-5', key: 'fqif7o' }],
    ['path', { d: 'M17 3h5v5', key: '1o3tu8' }],
  ],
  screw: [
    ['path', { d: 'M10 9v10', key: 'fk50ew' }],
    ['path', { d: 'M14 13v2', key: '1x1eb0' }],
    [
      'path',
      {
        d: 'M16.5 10.5 5.706 21.294A2.4 2.4 0 0 1 4.002 22H2.5a.5.5 0 0 1-.5-.5v-1.502a2.4 2.4 0 0 1 .706-1.704L13.5 7.5',
        key: '1dp1rf',
      },
    ],
    [
      'path',
      {
        d: 'M20.819 11.575a6 6 0 0 0 .969-5.162.6.6 0 0 0-.981-.219l-.455.454a1.2 1.2 0 0 1-1.704 0l-1.296-1.296a1.2 1.2 0 0 1 0-1.704l.454-.453a.595.595 0 0 0-.219-.98 6 6 0 0 0-5.162.967 2 2 0 0 0-.222 3.019l5.596 5.597a2 2 0 0 0 3.02-.222',
        key: '1u4zd7',
      },
    ],
    ['path', { d: 'M6 13v8', key: '1f4euz' }],
  ],
  screwdriver: [
    [
      'path',
      {
        d: 'M17 7h2.75a1 1 0 0 0 .874-.515l1.25-2.253a1 1 0 0 0-.168-1.194l-.75-.747a1 1 0 0 0-1.041-.233l-2.4 1.318A1 1 0 0 0 17 4.25zl-5 5',
        key: '6291n8',
      },
    ],
    [
      'path',
      {
        d: 'M9.648 11.351a1.2 1.2 0 0 1 1.703 0l1.295 1.297a1.2 1.2 0 0 1 0 1.704l-.312.312c-.264.264-.605.43-.94.595a2.5 2.5 0 0 0-1.135 1.136c-.166.335-.332.677-.597.94L5.623 21.38a2.1 2.1 0 0 1-3.462-2.312 2.1 2.1 0 0 1 .46-.688l4.04-4.042c.264-.265.607-.432.943-.597a2.5 2.5 0 0 0 1.136-1.137c.166-.337.333-.68.598-.945z',
        key: '1u89gx',
      },
    ],
  ],
  'scroll-text': [
    ['path', { d: 'M15 12h-5', key: 'r7krc0' }],
    ['path', { d: 'M15 8h-5', key: '1khuty' }],
    ['path', { d: 'M19 17V5a2 2 0 0 0-2-2H4', key: 'zz82l3' }],
    [
      'path',
      {
        d: 'M8 21h12a2 2 0 0 0 2-2v-1a1 1 0 0 0-1-1H11a1 1 0 0 0-1 1v1a2 2 0 1 1-4 0V5a2 2 0 1 0-4 0v2a1 1 0 0 0 1 1h3',
        key: '1ph1d7',
      },
    ],
  ],
  scroll: [
    ['path', { d: 'M19 17V5a2 2 0 0 0-2-2H4', key: 'zz82l3' }],
    [
      'path',
      {
        d: 'M8 21h12a2 2 0 0 0 2-2v-1a1 1 0 0 0-1-1H11a1 1 0 0 0-1 1v1a2 2 0 1 1-4 0V5a2 2 0 1 0-4 0v2a1 1 0 0 0 1 1h3',
        key: '1ph1d7',
      },
    ],
  ],
  'search-check': [
    ['path', { d: 'm8 11 2 2 4-4', key: '1sed1v' }],
    ['circle', { cx: '11', cy: '11', r: '8', key: '4ej97u' }],
    ['path', { d: 'm21 21-4.3-4.3', key: '1qie3q' }],
  ],
  'search-code': [
    ['path', { d: 'm13 13.5 2-2.5-2-2.5', key: '1rvxrh' }],
    ['path', { d: 'm21 21-4.3-4.3', key: '1qie3q' }],
    ['path', { d: 'M9 8.5 7 11l2 2.5', key: '6ffwbx' }],
    ['circle', { cx: '11', cy: '11', r: '8', key: '4ej97u' }],
  ],
  'search-exclamation-point': [
    ['circle', { cx: '11', cy: '11', r: '8', key: '4ej97u' }],
    ['path', { d: 'm21 21-4.3-4.3', key: '1qie3q' }],
    ['path', { d: 'M11 7v4', key: 'm2edmq' }],
    ['path', { d: 'M11 15h.01', key: 'k85uqc' }],
  ],
  'search-slash': [
    ['path', { d: 'm13.5 8.5-5 5', key: '1cs55j' }],
    ['circle', { cx: '11', cy: '11', r: '8', key: '4ej97u' }],
    ['path', { d: 'm21 21-4.3-4.3', key: '1qie3q' }],
  ],
  'search-sparkles': [
    ['path', { d: 'M14 3h2', key: '1d12a5' }],
    ['path', { d: 'M15 2v2', key: '13l42r' }],
    ['path', { d: 'M18.419 14A8 8 0 1 1 10 3.062', key: '1hnmbs' }],
    ['path', { d: 'M19 6v4', key: '1fgezn' }],
    ['path', { d: 'm21 21-4.34-4.34', key: '14j7rj' }],
    ['path', { d: 'M21 8h-4', key: 'w91bx' }],
  ],
  'search-x': [
    ['path', { d: 'm13.5 8.5-5 5', key: '1cs55j' }],
    ['path', { d: 'm8.5 8.5 5 5', key: 'a8mexj' }],
    ['circle', { cx: '11', cy: '11', r: '8', key: '4ej97u' }],
    ['path', { d: 'm21 21-4.3-4.3', key: '1qie3q' }],
  ],
  search: [
    ['path', { d: 'm21 21-4.34-4.34', key: '14j7rj' }],
    ['circle', { cx: '11', cy: '11', r: '8', key: '4ej97u' }],
  ],
  section: [
    ['path', { d: 'M16 5a4 3 0 0 0-8 0c0 4 8 3 8 7a4 3 0 0 1-8 0', key: 'vqan6v' }],
    ['path', { d: 'M8 19a4 3 0 0 0 8 0c0-4-8-3-8-7a4 3 0 0 1 8 0', key: 'wdjd8o' }],
  ],
  'send-horizontal': [
    ['path', { d: 'M22 12H6', key: '1wcoib' }],
    [
      'path',
      {
        d: 'M3.1 5.43a1 1 0 0 1 1.28-1.35l17 7a1 1 0 0 1 0 1.84l-17 7a1 1 0 0 1-1.28-1.35l2.5-5.28a3 3 0 0 0 0-2.58z',
        key: 'yaz3nu',
      },
    ],
  ],
  'send-to-back': [
    ['rect', { x: '14', y: '14', width: '8', height: '8', rx: '2', key: '1b0bso' }],
    ['rect', { x: '2', y: '2', width: '8', height: '8', rx: '2', key: '1x09vl' }],
    ['path', { d: 'M7 14v1a2 2 0 0 0 2 2h1', key: 'pao6x6' }],
    ['path', { d: 'M14 7h1a2 2 0 0 1 2 2v1', key: '19tdru' }],
  ],
  send: [
    [
      'path',
      {
        d: 'M10.03 15.76a3 3 0 0 0-1.8-1.8l-5.71-2.08a1 1 0 0 1 .1-1.8l17-7a1 1 0 0 1 1.3 1.3l-7 17a1 1 0 0 1-1.86-.04z',
        key: '16rpl6',
      },
    ],
    ['path', { d: 'M20.7 3.3 9.34 14.66', key: 'zlf921' }],
  ],
  'separator-horizontal': [
    ['path', { d: 'm16 16-4 4-4-4', key: '3dv8je' }],
    ['path', { d: 'M3 12h18', key: '1i2n21' }],
    ['path', { d: 'm8 8 4-4 4 4', key: '2bscm2' }],
  ],
  'separator-vertical': [
    ['path', { d: 'M12 3v18', key: '108xh3' }],
    ['path', { d: 'm16 16 4-4-4-4', key: '1js579' }],
    ['path', { d: 'm8 8-4 4 4 4', key: '1whems' }],
  ],
  'server-cog': [
    ['path', { d: 'm10.852 14.772-.383.923', key: '11vil6' }],
    ['path', { d: 'M13.148 14.772a3 3 0 1 0-2.296-5.544l-.383-.923', key: '1v3clb' }],
    ['path', { d: 'm13.148 9.228.383-.923', key: 't2zzyc' }],
    ['path', { d: 'm13.53 15.696-.382-.924a3 3 0 1 1-2.296-5.544', key: '1bxfiv' }],
    ['path', { d: 'm14.772 10.852.923-.383', key: 'k9m8cz' }],
    ['path', { d: 'm14.772 13.148.923.383', key: '1xvhww' }],
    ['path', { d: 'M4.5 10H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-.5', key: 'tn8das' }],
    ['path', { d: 'M4.5 14H4a2 2 0 0 0-2 2v4a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-4a2 2 0 0 0-2-2h-.5', key: '1g2pve' }],
    ['path', { d: 'M6 18h.01', key: 'uhywen' }],
    ['path', { d: 'M6 6h.01', key: '1utrut' }],
    ['path', { d: 'm9.228 10.852-.923-.383', key: '1wtb30' }],
    ['path', { d: 'm9.228 13.148-.923.383', key: '1a830x' }],
  ],
  'server-crash': [
    ['path', { d: 'M6 10H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2', key: '4b9dqc' }],
    ['path', { d: 'M6 14H4a2 2 0 0 0-2 2v4a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-4a2 2 0 0 0-2-2h-2', key: '22nnkd' }],
    ['path', { d: 'M6 6h.01', key: '1utrut' }],
    ['path', { d: 'M6 18h.01', key: 'uhywen' }],
    ['path', { d: 'm13 6-4 6h6l-4 6', key: '14hqih' }],
  ],
  'server-nas': [
    ['path', { d: 'M10 16V8', key: 'fb68vz' }],
    ['path', { d: 'M14 16V8', key: 'gtc397' }],
    ['path', { d: 'M18 16V8', key: '11p9wf' }],
    ['path', { d: 'M6 12h.01', key: 'c2rlol' }],
    ['path', { d: 'M6 16h.01', key: '1pmjb7' }],
    ['rect', { x: '2', y: '4', width: '20', height: '16', rx: '2', key: 'izxlao' }],
  ],
  'server-off': [
    ['path', { d: 'M7 2h13a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-5', key: 'bt2siv' }],
    ['path', { d: 'M10 10 2.5 2.5C2 2 2 2.5 2 5v3a2 2 0 0 0 2 2z', key: '1n06ze' }],
    ['path', { d: 'M22 17v-1a2 2 0 0 0-2-2h-1', key: '1iynyr' }],
    ['path', { d: 'M4 14a2 2 0 0 0-2 2v4a2 2 0 0 0 2 2h16.5l1-.5.5.5-8-8z', key: '1e7uuc' }],
    ['path', { d: 'M6 18h.01', key: 'uhywen' }],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
  ],
  'server-plus': [
    ['path', { d: 'M12.5 10H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v2', key: 's66i12' }],
    ['path', { d: 'M16 12h6', key: '15xry1' }],
    ['path', { d: 'M19 9v6', key: '1kf5t6' }],
    ['path', { d: 'M22 18v2a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h8.5', key: 'lo70fm' }],
    ['path', { d: 'M6 18h.01', key: 'uhywen' }],
    ['path', { d: 'M6 6h.01', key: '1utrut' }],
  ],
  server: [
    ['rect', { width: '20', height: '8', x: '2', y: '2', rx: '2', ry: '2', key: 'ngkwjq' }],
    ['rect', { width: '20', height: '8', x: '2', y: '14', rx: '2', ry: '2', key: 'iecqi9' }],
    ['line', { x1: '6', x2: '6.01', y1: '6', y2: '6', key: '16zg32' }],
    ['line', { x1: '6', x2: '6.01', y1: '18', y2: '18', key: 'nzw8ys' }],
  ],
  'settings-2': [
    ['path', { d: 'M14 17H5', key: 'gfn3mx' }],
    ['path', { d: 'M19 7h-9', key: '6i9tg' }],
    ['circle', { cx: '17', cy: '17', r: '3', key: '18b49y' }],
    ['circle', { cx: '7', cy: '7', r: '3', key: 'dfmy0x' }],
  ],
  settings: [
    [
      'path',
      {
        d: 'M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915',
        key: '1i5ecw',
      },
    ],
    ['circle', { cx: '12', cy: '12', r: '3', key: '1v7zrd' }],
  ],
  shapes: [
    [
      'path',
      { d: 'M8.3 10a.7.7 0 0 1-.626-1.079L11.4 3a.7.7 0 0 1 1.198-.043L16.3 8.9a.7.7 0 0 1-.572 1.1Z', key: '1bo67w' },
    ],
    ['rect', { x: '3', y: '14', width: '7', height: '7', rx: '1', key: '1bkyp8' }],
    ['circle', { cx: '17.5', cy: '17.5', r: '3.5', key: 'w3z12y' }],
  ],
  'share-2': [
    ['circle', { cx: '18', cy: '5', r: '3', key: 'gq8acd' }],
    ['circle', { cx: '6', cy: '12', r: '3', key: 'w7nqdw' }],
    ['circle', { cx: '18', cy: '19', r: '3', key: '1xt0gg' }],
    ['line', { x1: '8.59', x2: '15.42', y1: '13.51', y2: '17.49', key: '47mynk' }],
    ['line', { x1: '15.41', x2: '8.59', y1: '6.51', y2: '10.49', key: '1n3mei' }],
  ],
  share: [
    ['path', { d: 'M12 2v13', key: '1km8f5' }],
    ['path', { d: 'm16 6-4-4-4 4', key: '13yo43' }],
    ['path', { d: 'M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8', key: '1b2hhj' }],
  ],
  sheet: [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', ry: '2', key: '1m3agn' }],
    ['line', { x1: '3', x2: '21', y1: '9', y2: '9', key: '1vqk6q' }],
    ['line', { x1: '3', x2: '21', y1: '15', y2: '15', key: 'o2sbyz' }],
    ['line', { x1: '9', x2: '9', y1: '9', y2: '21', key: '1ib60c' }],
    ['line', { x1: '15', x2: '15', y1: '9', y2: '21', key: '1n26ft' }],
  ],
  shell: [
    [
      'path',
      {
        d: 'M14 11a2 2 0 1 1-4 0 4 4 0 0 1 8 0 6 6 0 0 1-12 0 8 8 0 0 1 16 0 10 10 0 1 1-20 0 11.93 11.93 0 0 1 2.42-7.22 2 2 0 1 1 3.16 2.44',
        key: '1cn552',
      },
    ],
  ],
  'shelving-unit': [
    ['path', { d: 'M12 12V9a1 1 0 0 0-1-1H9a1 1 0 0 0-1 1v3', key: 'wiz68x' }],
    ['path', { d: 'M16 20v-3a1 1 0 0 0-1-1h-2a1 1 0 0 0-1 1v3', key: '1b59c4' }],
    ['path', { d: 'M20 22V2', key: '1bnhr8' }],
    ['path', { d: 'M4 12h16', key: '1lakjw' }],
    ['path', { d: 'M4 20h16', key: '14thso' }],
    ['path', { d: 'M4 2v20', key: 'gtpd5x' }],
    ['path', { d: 'M4 4h16', key: '1bkgr1' }],
  ],
  'shield-ban': [
    [
      'path',
      {
        d: 'M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z',
        key: 'oel41y',
      },
    ],
    ['path', { d: 'm4.243 5.21 14.39 12.472', key: '1c9a7c' }],
  ],
  'shield-check': [
    [
      'path',
      {
        d: 'M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z',
        key: 'oel41y',
      },
    ],
    ['path', { d: 'm9 12 2 2 4-4', key: 'dzmm74' }],
  ],
  'shield-cog-corner': [
    [
      'path',
      {
        d: 'M11 22c-3.806-1.45-7-3.966-7-9V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1v4',
        key: 'hf1sz5',
      },
    ],
    ['path', { d: 'M14.923 16.547 14 16.164', key: '41f878' }],
    ['path', { d: 'm14.923 18.843-.923.383', key: '82rvv5' }],
    ['path', { d: 'M16.547 14.923 16.164 14', key: '1r7ypn' }],
    ['path', { d: 'm16.547 20.467-.383.924', key: 'au4kyj' }],
    ['path', { d: 'm18.843 14.923.383-.923', key: '1cbrwq' }],
    ['path', { d: 'm19.225 21.391-.382-.924', key: '1u2bh9' }],
    ['path', { d: 'm20.467 16.547.923-.383', key: 'cprboc' }],
    ['path', { d: 'm20.467 18.843.923.383', key: 'inm8l2' }],
    ['circle', { cx: '17.695', cy: '17.695', r: '3', key: '1i1rmh' }],
  ],
  'shield-cog': [
    ['path', { d: 'm10.929 14.467-.383.924', key: 'hdyevy' }],
    ['path', { d: 'M10.929 8.923 10.546 8', key: '1nr44d' }],
    ['path', { d: 'M13.225 8.923 13.608 8', key: 'aewley' }],
    ['path', { d: 'm13.607 15.391-.382-.924', key: 'm37gf1' }],
    ['path', { d: 'm14.849 10.547.923-.383', key: '1d3c4q' }],
    ['path', { d: 'm14.849 12.843.923.383', key: 'lmvhy3' }],
    [
      'path',
      {
        d: 'M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z',
        key: 'oel41y',
      },
    ],
    ['path', { d: 'm9.305 10.547-.923-.383', key: '1d13ox' }],
    ['path', { d: 'm9.305 12.843-.923.383', key: '7wxwh5' }],
    ['circle', { cx: '12.077', cy: '11.695', r: '3', key: 'fse9k8' }],
  ],
  'shield-ellipsis': [
    [
      'path',
      {
        d: 'M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z',
        key: 'oel41y',
      },
    ],
    ['path', { d: 'M8 12h.01', key: 'czm47f' }],
    ['path', { d: 'M12 12h.01', key: '1mp3jc' }],
    ['path', { d: 'M16 12h.01', key: '1l6xoz' }],
  ],
  'shield-exclamation-point': [
    [
      'path',
      {
        d: 'M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z',
        key: 'oel41y',
      },
    ],
    ['path', { d: 'M12 8v4', key: '1got3b' }],
    ['path', { d: 'M12 16h.01', key: '1drbdi' }],
  ],
  'shield-half': [
    [
      'path',
      {
        d: 'M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z',
        key: 'oel41y',
      },
    ],
    ['path', { d: 'M12 22V2', key: 'zs6s6o' }],
  ],
  'shield-house': [
    [
      'path',
      {
        d: 'M15 22a1 1 0 0 1-1-1v-4a1 1 0 0 1 .445-.832l3-2a1 1 0 0 1 1.11 0l3 2A1 1 0 0 1 22 17v4a1 1 0 0 1-1 1z',
        key: '1p1rcz',
      },
    ],
    ['path', { d: 'M18 22v-3', key: '1t1ugv' }],
    [
      'path',
      {
        d: 'M20 10.418V6a1 1 0 0 0-1-1c-2 0-4.49-1.19-6.24-2.72a1.17 1.17 0 0 0-1.52 0C9.5 3.8 7 5 5 5a1 1 0 0 0-1 1v7c0 4.602 2.67 7.1 6.037 8.603',
        key: 'u61pg5',
      },
    ],
  ],
  'shield-keyhole': [
    ['path', { d: 'M12 13v3', key: 'gkc6qb' }],
    [
      'path',
      {
        d: 'M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z',
        key: 'oel41y',
      },
    ],
    ['circle', { cx: '12', cy: '11', r: '2', key: '1yggc4' }],
  ],
  'shield-lock': [
    [
      'path',
      {
        d: 'M20 9.807V6a1 1 0 0 0-1-1c-2 0-4.49-1.19-6.24-2.72a1.17 1.17 0 0 0-1.52 0C9.5 3.8 7 5 5 5a1 1 0 0 0-1 1v7c0 3.88 2.107 6.254 5 7.796',
        key: '9kanf7',
      },
    ],
    ['path', { d: 'M19 17v-2a2 2 0 0 0-4 0v2', key: '8u2x1o' }],
    ['rect', { x: '13', y: '17', width: '8', height: '5', rx: '1', key: '2y8vuh' }],
  ],
  'shield-minus': [
    [
      'path',
      {
        d: 'M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z',
        key: 'oel41y',
      },
    ],
    ['path', { d: 'M9 12h6', key: '1c52cq' }],
  ],
  'shield-off': [
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
    [
      'path',
      { d: 'M5 5a1 1 0 0 0-1 1v7c0 5 3.5 7.5 7.67 8.94a1 1 0 0 0 .67.01c2.35-.82 4.48-1.97 5.9-3.71', key: '1jlk70' },
    ],
    [
      'path',
      {
        d: 'M9.309 3.652A12.3 12.3 0 0 0 11.24 2.28a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1v7a10 10 0 0 1-.08 1.264',
        key: '1nm52a',
      },
    ],
  ],
  'shield-plus': [
    [
      'path',
      {
        d: 'M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z',
        key: 'oel41y',
      },
    ],
    ['path', { d: 'M9 12h6', key: '1c52cq' }],
    ['path', { d: 'M12 9v6', key: '199k2o' }],
  ],
  'shield-question-mark': [
    [
      'path',
      {
        d: 'M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z',
        key: 'oel41y',
      },
    ],
    ['path', { d: 'M9 9.5a3 2.5 0 0 1 6 0c0 2-2 2-3 3.5', key: '1k8m61' }],
    ['path', { d: 'M12 17h.01', key: 'p32p05' }],
  ],
  'shield-user': [
    [
      'path',
      {
        d: 'M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z',
        key: 'oel41y',
      },
    ],
    ['path', { d: 'M6.376 18.91a6 6 0 0 1 11.249.003', key: 'hnjrf2' }],
    ['circle', { cx: '12', cy: '11', r: '4', key: '1gt34v' }],
  ],
  'shield-x': [
    [
      'path',
      {
        d: 'M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z',
        key: 'oel41y',
      },
    ],
    ['path', { d: 'm14.5 9.5-5 5', key: '17q4r4' }],
    ['path', { d: 'm9.5 9.5 5 5', key: '18nt4w' }],
  ],
  shield: [
    [
      'path',
      {
        d: 'M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z',
        key: 'oel41y',
      },
    ],
  ],
  'ship-cargo': [
    ['path', { d: 'M12 15v-3', key: '1rb51w' }],
    ['path', { d: 'M12 2v2', key: 'tus03m' }],
    [
      'path',
      {
        d: 'M16.5 12V9a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1V5a1 1 0 0 0-1-1h-13a1 1 0 0 0-1 1v2a1 1 0 0 0 1 1h1a1 1 0 0 1 1 1v3',
        key: 'knpupb',
      },
    ],
    [
      'path',
      {
        d: 'M19.38 19c1.076-1.815 1.636-4.89 1.628-6.008a1 1 0 0 0-1-.992H3.984a1 1 0 0 0-1 .984c-.03 1.86.97 5.621 2.826 7.776',
        key: '16fckc',
      },
    ],
    [
      'path',
      {
        d: 'M2 20c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1s1.2 1 2.5 1c2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1',
        key: '1l8w7g',
      },
    ],
  ],
  'ship-wheel': [
    ['circle', { cx: '12', cy: '12', r: '8', key: '46899m' }],
    ['path', { d: 'M12 2v7.5', key: '1e5rl5' }],
    ['path', { d: 'm19 5-5.23 5.23', key: '1ezxxf' }],
    ['path', { d: 'M22 12h-7.5', key: 'le1719' }],
    ['path', { d: 'm19 19-5.23-5.23', key: 'p3fmgn' }],
    ['path', { d: 'M12 14.5V22', key: 'dgcmos' }],
    ['path', { d: 'M10.23 13.77 5 19', key: 'qwopd4' }],
    ['path', { d: 'M9.5 12H2', key: 'r7bup8' }],
    ['path', { d: 'M10.23 10.23 5 5', key: 'k2y7lj' }],
    ['circle', { cx: '12', cy: '12', r: '2.5', key: 'ix0uyj' }],
  ],
  ship: [
    ['path', { d: 'M12 2v2', key: 'tus03m' }],
    ['path', { d: 'M12 9.189V13', key: 'yp40p3' }],
    ['path', { d: 'M19 12V6a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2v6', key: '12alt7' }],
    [
      'path',
      {
        d: 'M19.38 19A11.6 11.6 0 0 0 21 13l-8.188-3.639a2 2 0 0 0-1.624 0L3 13.001a11.6 11.6 0 0 0 2.81 7.76',
        key: '1izy8u',
      },
    ],
    [
      'path',
      {
        d: 'M2 20c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1s1.2 1 2.5 1c2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1',
        key: '1l8w7g',
      },
    ],
  ],
  shirt: [
    [
      'path',
      {
        d: 'M20.38 3.46 16 2a4 4 0 0 1-8 0L3.62 3.46a2 2 0 0 0-1.34 2.23l.58 3.47a1 1 0 0 0 .99.84H6v10c0 1.1.9 2 2 2h8a2 2 0 0 0 2-2V10h2.15a1 1 0 0 0 .99-.84l.58-3.47a2 2 0 0 0-1.34-2.23',
        key: '1k5iqs',
      },
    ],
  ],
  'shopping-bag': [
    ['path', { d: 'M16 10a4 4 0 0 1-8 0', key: '1ltviw' }],
    ['path', { d: 'M3.103 6.034h17.794', key: 'awc11p' }],
    [
      'path',
      {
        d: 'M3.4 5.467a2 2 0 0 0-.4 1.2V20a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6.667a2 2 0 0 0-.4-1.2l-2-2.667A2 2 0 0 0 17 2H7a2 2 0 0 0-1.6.8z',
        key: 'o988cm',
      },
    ],
  ],
  'shopping-basket': [
    ['path', { d: 'm15 11-1 9', key: '5wnq3a' }],
    ['path', { d: 'm19 11-4-7', key: 'cnml18' }],
    ['path', { d: 'M2 11h20', key: '3eubbj' }],
    ['path', { d: 'm3.5 11 1.6 7.4a2 2 0 0 0 2 1.6h9.8a2 2 0 0 0 2-1.6l1.7-7.4', key: 'yiazzp' }],
    ['path', { d: 'M4.5 15.5h15', key: '13mye1' }],
    ['path', { d: 'm5 11 4-7', key: '116ra9' }],
    ['path', { d: 'm9 11 1 9', key: '1ojof7' }],
  ],
  'shopping-cart-minus': [
    ['path', { d: 'M16 5h6', key: '1vod17' }],
    ['path', { d: 'm2.05 2.05 1.099-.028a1 1 0 0 1 1.008.815l2.69 14.347A1 1 0 0 0 7.83 18H18', key: 'uebgi3' }],
    ['path', { d: 'M4.564 5H12', key: '11wyuq' }],
    ['path', { d: 'M6.25 14h12.712a2 2 0 0 0 1.991-1.57l.514-3.113', key: '17vln4' }],
    ['circle', { cx: '18', cy: '20', r: '2', key: 't9985n' }],
    ['circle', { cx: '8', cy: '20', r: '2', key: 'ckkr5m' }],
  ],
  'shopping-cart-plus': [
    ['path', { d: 'M16 5h6', key: '1vod17' }],
    ['path', { d: 'M19 2v6', key: '4bpg5p' }],
    ['path', { d: 'm2.05 2.05 1.099-.028a1 1 0 0 1 1.008.815l2.69 14.347A1 1 0 0 0 7.83 18H18', key: 'uebgi3' }],
    ['path', { d: 'M4.564 5H12', key: '11wyuq' }],
    ['path', { d: 'M6.25 14h12.712a2 2 0 0 0 1.991-1.57l.172-1.041', key: '629hr6' }],
    ['circle', { cx: '18', cy: '20', r: '2', key: 't9985n' }],
    ['circle', { cx: '8', cy: '20', r: '2', key: 'ckkr5m' }],
  ],
  'shopping-cart': [
    ['path', { d: 'm2.05 2.05 1.099-.028a1 1 0 0 1 1.008.815l2.69 14.347A1 1 0 0 0 7.83 18H18', key: 'uebgi3' }],
    ['path', { d: 'M4.563 5h16.435a1 1 0 0 1 .981 1.204l-1.026 6.226A2 2 0 0 1 18.962 14H6.25', key: '1j7c9p' }],
    ['circle', { cx: '18', cy: '20', r: '2', key: 't9985n' }],
    ['circle', { cx: '8', cy: '20', r: '2', key: 'ckkr5m' }],
  ],
  shovel: [
    [
      'path',
      {
        d: 'M21.56 4.56a1.5 1.5 0 0 1 0 2.122l-.47.47a3 3 0 0 1-4.212-.03 3 3 0 0 1 0-4.243l.44-.44a1.5 1.5 0 0 1 2.121 0z',
        key: '1gcedi',
      },
    ],
    [
      'path',
      {
        d: 'M3 22a1 1 0 0 1-1-1v-3.586a1 1 0 0 1 .293-.707l3.355-3.355a1.205 1.205 0 0 1 1.704 0l3.296 3.296a1.205 1.205 0 0 1 0 1.704l-3.355 3.355a1 1 0 0 1-.707.293z',
        key: 'pg9kv3',
      },
    ],
    ['path', { d: 'm9 15 7.879-7.878', key: '1o1zgh' }],
  ],
  'shower-head': [
    ['path', { d: 'm4 4 2.5 2.5', key: 'uv2vmf' }],
    ['path', { d: 'M13.5 6.5a4.95 4.95 0 0 0-7 7', key: 'frdkwv' }],
    ['path', { d: 'M15 5 5 15', key: '1ag8rq' }],
    ['path', { d: 'M14 17v.01', key: 'eokfpp' }],
    ['path', { d: 'M10 16v.01', key: '14uyyl' }],
    ['path', { d: 'M13 13v.01', key: '1v1k97' }],
    ['path', { d: 'M16 10v.01', key: '5169yg' }],
    ['path', { d: 'M11 20v.01', key: 'cj92p8' }],
    ['path', { d: 'M17 14v.01', key: '11cswd' }],
    ['path', { d: 'M20 11v.01', key: '19e0od' }],
  ],
  shredder: [
    ['path', { d: 'M4 13V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.706.706l3.588 3.588A2.4 2.4 0 0 1 20 8v5', key: '1eob4r' }],
    ['path', { d: 'M14 2v5a1 1 0 0 0 1 1h5', key: 'wfsgrz' }],
    ['path', { d: 'M10 22v-5', key: 'sfixh4' }],
    ['path', { d: 'M14 19v-2', key: 'pdve8j' }],
    ['path', { d: 'M18 20v-3', key: 'uox2gk' }],
    ['path', { d: 'M2 13h20', key: '5evz65' }],
    ['path', { d: 'M6 20v-3', key: 'c6pdcb' }],
  ],
  'shrimp-off': [
    ['path', { d: 'M10 2a3.28 3.28 0 0 0 3.227 1.798l6.17-.561A1 1 0 1 1 19.614 8H13.5', key: 'e4izg8' }],
    ['path', { d: 'M11 20c-.5.5-1.12 1-2.5 1a1 1 0 0 1 0-5H12a7 7 0 0 0 3.283-.817', key: 'qfzrbp' }],
    ['path', { d: 'M11 22c-.5-.5-1.12-1-2.5-1a6.5 6.5 0 0 1-5.63-3.25 6.44 6.44 0 0 1 5.236-9.744', key: 'mgkith' }],
    ['path', { d: 'M18.04 12.54A7 7 0 0 0 19 9V8', key: 'pr5xli' }],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
    ['path', { d: 'M8 16c-2 0-4.5-4-4-6', key: '1f5g8v' }],
    ['path', { d: 'M9.43 9.33A8.5 8.5 0 0 0 10 16', key: '1icks4' }],
  ],
  shrimp: [
    [
      'path',
      {
        d: 'M10 2a3.28 3.28 0 0 0 3.227 1.798l6.17-.561A1 1 0 1 1 19.614 8H8.5a6.44 6.44 0 0 0-5.63 9.75A6.5 6.5 0 0 0 8.5 21c1.38 0 2-.5 2.5-1',
        key: 'oh5h2q',
      },
    ],
    ['path', { d: 'M10 8a8.5 8.5 0 0 0 0 8', key: '1vr5hb' }],
    ['path', { d: 'M11 22c-.5-.5-1.12-1-2.5-1a1 1 0 0 1 0-5H12a7 7 0 0 0 7-7V8', key: 'pkr8io' }],
    ['path', { d: 'M13 12h.01', key: '1nih16' }],
    ['path', { d: 'M8 16c-2 0-4.5-4-4-6', key: '1f5g8v' }],
  ],
  shrink: [
    ['path', { d: 'm15 15 6 6m-6-6v4.8m0-4.8h4.8', key: '17vawe' }],
    ['path', { d: 'M9 19.8V15m0 0H4.2M9 15l-6 6', key: 'chjx8e' }],
    ['path', { d: 'M15 4.2V9m0 0h4.8M15 9l6-6', key: 'lav6yq' }],
    ['path', { d: 'M9 4.2V9m0 0H4.2M9 9 3 3', key: '1pxi2q' }],
  ],
  shrub: [
    ['path', { d: 'M12 22v-5.172a2 2 0 0 0-.586-1.414L9.5 13.5', key: '1p17fm' }],
    ['path', { d: 'M14.5 14.5 12 17', key: 'dy5w4y' }],
    ['path', { d: 'M17 8.8A6 6 0 0 1 13.8 20H10A6.5 6.5 0 0 1 7 8a5 5 0 0 1 10 0z', key: '6z7b3o' }],
  ],
  shuffle: [
    ['path', { d: 'm18 14 4 4-4 4', key: '10pe0f' }],
    ['path', { d: 'm18 2 4 4-4 4', key: 'pucp1d' }],
    ['path', { d: 'M2 18h1.973a4 4 0 0 0 3.3-1.7l5.454-8.6a4 4 0 0 1 3.3-1.7H22', key: '1ailkh' }],
    ['path', { d: 'M2 6h1.972a4 4 0 0 1 3.6 2.2', key: 'km57vx' }],
    ['path', { d: 'M22 18h-6.041a4 4 0 0 1-3.3-1.8l-.359-.45', key: 'os18l9' }],
  ],
  shuttlecock: [
    ['path', { d: 'm12 18-6-6-2.796 2.796a1 1 0 0 0 6 6z', key: '1ywp4f' }],
    ['path', { d: 'm19 10 2.316.772a1 1 0 0 1 .684.949v2.535a1 1 0 0 1-.713.958L12 18', key: '106s1e' }],
    ['path', { d: 'm3.204 14.796 6 6', key: '15snwb' }],
    ['path', { d: 'm6 12 2.786-9.287A1 1 0 0 1 9.744 2h2.535a1 1 0 0 1 .949.684L14 5', key: 'es583r' }],
    ['path', { d: 'm8 14 6-9h4a1 1 0 0 1 1 1v4l-9 6', key: 'k0xufc' }],
  ],
  sigma: [
    [
      'path',
      {
        d: 'M18 7V5a1 1 0 0 0-1-1H6.5a.5.5 0 0 0-.4.8l4.5 6a2 2 0 0 1 0 2.4l-4.5 6a.5.5 0 0 0 .4.8H17a1 1 0 0 0 1-1v-2',
        key: 'wuwx1p',
      },
    ],
  ],
  'signal-high': [
    ['path', { d: 'M2 20h.01', key: '4haj6o' }],
    ['path', { d: 'M7 20v-4', key: 'j294jx' }],
    ['path', { d: 'M12 20v-8', key: 'i3yub9' }],
    ['path', { d: 'M17 20V8', key: '1tkaf5' }],
  ],
  'signal-low': [
    ['path', { d: 'M2 20h.01', key: '4haj6o' }],
    ['path', { d: 'M7 20v-4', key: 'j294jx' }],
  ],
  'signal-medium': [
    ['path', { d: 'M2 20h.01', key: '4haj6o' }],
    ['path', { d: 'M7 20v-4', key: 'j294jx' }],
    ['path', { d: 'M12 20v-8', key: 'i3yub9' }],
  ],
  'signal-zero': [['path', { d: 'M2 20h.01', key: '4haj6o' }]],
  signal: [
    ['path', { d: 'M2 20h.01', key: '4haj6o' }],
    ['path', { d: 'M7 20v-4', key: 'j294jx' }],
    ['path', { d: 'M12 20v-8', key: 'i3yub9' }],
    ['path', { d: 'M17 20V8', key: '1tkaf5' }],
    ['path', { d: 'M22 4v16', key: 'sih9yq' }],
  ],
  signature: [
    [
      'path',
      {
        d: 'm21 17-2.156-1.868A.5.5 0 0 0 18 15.5v.5a1 1 0 0 1-1 1h-2a1 1 0 0 1-1-1c0-2.545-3.991-3.97-8.5-4a1 1 0 0 0 0 5c4.153 0 4.745-11.295 5.708-13.5a2.5 2.5 0 1 1 3.31 3.284',
        key: 'y32ogt',
      },
    ],
    ['path', { d: 'M3 21h18', key: 'itz85i' }],
  ],
  'signpost-big': [
    ['path', { d: 'M10 9H4L2 7l2-2h6', key: '1hq7x2' }],
    ['path', { d: 'M14 5h6l2 2-2 2h-6', key: 'bv62ej' }],
    ['path', { d: 'M10 22V4a2 2 0 1 1 4 0v18', key: 'eqpcf2' }],
    ['path', { d: 'M8 22h8', key: 'rmew8v' }],
  ],
  signpost: [
    ['path', { d: 'M12 13v8', key: '1l5pq0' }],
    ['path', { d: 'M12 3v3', key: '1n5kay' }],
    [
      'path',
      {
        d: 'M2.354 10.354a1.207 1.207 0 0 1 0-1.708l2.06-2.06A2 2 0 0 1 5.828 6h12.344a2 2 0 0 1 1.414.586l2.06 2.06a1.207 1.207 0 0 1 0 1.708l-2.06 2.06a2 2 0 0 1-1.414.586H5.828a2 2 0 0 1-1.414-.586z',
        key: '1tm261',
      },
    ],
  ],
  'siren-off': [
    ['path', { d: 'M12 12v6', key: '3ahymv' }],
    ['path', { d: 'M12 2v1', key: '11qlp1' }],
    ['path', { d: 'M12.707 7.05a5 5 0 0 1 4.243 4.243', key: '15s6xm' }],
    ['path', { d: 'M17 17v1H7a2 2 0 0 0-2 2v1a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-1a2 2 0 0 0-2-2', key: '10n5bo' }],
    ['path', { d: 'M18.5 4.5 18 5', key: 'g5sp9y' }],
    ['path', { d: 'M2 12h1', key: '1uaihz' }],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
    ['path', { d: 'M21 12h1', key: 'jtio3y' }],
    ['path', { d: 'M7 18v-6a5 5 0 0 1 1.464-3.536', key: '3ca0xp' }],
  ],
  siren: [
    ['path', { d: 'M7 18v-6a5 5 0 1 1 10 0v6', key: 'pcx96s' }],
    ['path', { d: 'M5 21a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-1a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2z', key: '1b4s83' }],
    ['path', { d: 'M21 12h1', key: 'jtio3y' }],
    ['path', { d: 'M18.5 4.5 18 5', key: 'g5sp9y' }],
    ['path', { d: 'M2 12h1', key: '1uaihz' }],
    ['path', { d: 'M12 2v1', key: '11qlp1' }],
    ['path', { d: 'm4.929 4.929.707.707', key: '1i51kw' }],
    ['path', { d: 'M12 12v6', key: '3ahymv' }],
  ],
  'sixteenth-notes': [
    ['path', { d: 'M21 16V3a1 1 0 0 0-1.28-.96l-10 2.917a1 1 0 0 0-.72.96V19', key: 'uy6ho8' }],
    ['path', { d: 'M21 6 9 9.5', key: '1w47ha' }],
    ['circle', { cx: '18', cy: '16', r: '3', key: '1hluhg' }],
    ['circle', { cx: '6', cy: '19', r: '3', key: '1kj8tv' }],
  ],
  'skip-back': [
    [
      'path',
      { d: 'M17.971 4.285A2 2 0 0 1 21 6v12a2 2 0 0 1-3.029 1.715l-9.997-5.998a2 2 0 0 1-.003-3.432z', key: '15892j' },
    ],
    ['path', { d: 'M3 20V4', key: '1ptbpl' }],
  ],
  'skip-forward': [
    ['path', { d: 'M21 4v16', key: '7j8fe9' }],
    [
      'path',
      { d: 'M6.029 4.285A2 2 0 0 0 3 6v12a2 2 0 0 0 3.029 1.715l9.997-5.998a2 2 0 0 0 .003-3.432z', key: 'zs4d6' },
    ],
  ],
  skull: [
    ['path', { d: 'm12.5 17-.5-1-.5 1z', key: '1sevzv' }],
    [
      'path',
      {
        d: 'M15 22a1 1 0 0 0 1-1v-1a2 2 0 0 0 1.56-3.25 8 8 0 1 0-11.12 0A2 2 0 0 0 8 20v1a1 1 0 0 0 1 1z',
        key: '1o5pge',
      },
    ],
    ['circle', { cx: '15', cy: '12', r: '1', key: '1tmaij' }],
    ['circle', { cx: '9', cy: '12', r: '1', key: '1vctgf' }],
  ],
  slash: [['path', { d: 'M22 2 2 22', key: 'y4kqgn' }]],
  slice: [
    [
      'path',
      {
        d: 'M11 16.586V19a1 1 0 0 1-1 1H2L18.37 3.63a1 1 0 1 1 3 3l-9.663 9.663a1 1 0 0 1-1.414 0L8 14',
        key: '1sllp5',
      },
    ],
  ],
  'sliders-horizontal': [
    ['path', { d: 'M10 5H3', key: '1qgfaw' }],
    ['path', { d: 'M12 19H3', key: 'yhmn1j' }],
    ['path', { d: 'M14 3v4', key: '1sua03' }],
    ['path', { d: 'M16 17v4', key: '1q0r14' }],
    ['path', { d: 'M21 12h-9', key: '1o4lsq' }],
    ['path', { d: 'M21 19h-5', key: '1rlt1p' }],
    ['path', { d: 'M21 5h-7', key: '1oszz2' }],
    ['path', { d: 'M8 10v4', key: 'tgpxqk' }],
    ['path', { d: 'M8 12H3', key: 'a7s4jb' }],
  ],
  'sliders-vertical': [
    ['path', { d: 'M10 8h4', key: '1sr2af' }],
    ['path', { d: 'M12 21v-9', key: '17s77i' }],
    ['path', { d: 'M12 8V3', key: '13r4qs' }],
    ['path', { d: 'M17 16h4', key: 'h1uq16' }],
    ['path', { d: 'M19 12V3', key: 'o1uvq1' }],
    ['path', { d: 'M19 21v-5', key: 'qua636' }],
    ['path', { d: 'M3 14h4', key: 'bcjad9' }],
    ['path', { d: 'M5 10V3', key: 'cb8scm' }],
    ['path', { d: 'M5 21v-7', key: '1w1uti' }],
  ],
  'smartphone-charging': [
    ['path', { d: 'M12.667 8 10 12h4l-2.667 4', key: 'h9lk2d' }],
    ['rect', { x: '6', y: '2', width: '12', height: '20', rx: '2', ry: '2', key: '681lq1' }],
  ],
  'smartphone-nfc': [
    ['rect', { width: '7', height: '12', x: '2', y: '6', rx: '2', key: '1vrqr9' }],
    ['path', { d: 'M13 8.32a7.43 7.43 0 0 1 0 7.36', key: '1g306n' }],
    ['path', { d: 'M16.46 6.21a11.76 11.76 0 0 1 0 11.58', key: 'uqvjvo' }],
    ['path', { d: 'M19.91 4.1a15.91 15.91 0 0 1 .01 15.8', key: 'ujntz3' }],
  ],
  'smartphone-user-round': [
    ['path', { d: 'M10 18h.01', key: 'h775k' }],
    ['path', { d: 'M21 22a4 4 0 0 0-8 0', key: '1n7znx' }],
    ['path', { d: 'M9 22H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v4', key: 'lij925' }],
    ['circle', { cx: '17', cy: '15', r: '3', key: '1upz2a' }],
  ],
  smartphone: [
    ['rect', { x: '6', y: '2', width: '12', height: '20', rx: '2', ry: '2', key: '681lq1' }],
    ['path', { d: 'M12 18h.01', key: 'mhygvu' }],
  ],
  snail: [
    ['path', { d: 'M2 13a6 6 0 1 0 12 0 4 4 0 1 0-8 0 2 2 0 0 0 4 0', key: 'hneq2s' }],
    ['circle', { cx: '10', cy: '13', r: '8', key: '194lz3' }],
    ['path', { d: 'M2 21h12c4.4 0 8-3.6 8-8V7a2 2 0 1 0-4 0v6', key: 'ixqyt7' }],
    ['path', { d: 'm18 3 1.1 2.2', key: '1p69f5' }],
    ['path', { d: 'm22 3-1.1 2.2', key: 'kr8jmx' }],
  ],
  snowflake: [
    ['path', { d: 'm10 20-1.25-2.5L6 18', key: '18frcb' }],
    ['path', { d: 'M10 4 8.75 6.5 6 6', key: '7mghy3' }],
    ['path', { d: 'm14 20 1.25-2.5L18 18', key: '1chtki' }],
    ['path', { d: 'm14 4 1.25 2.5L18 6', key: '1b4wsy' }],
    ['path', { d: 'm17 21-3-6h-4', key: '15hhxa' }],
    ['path', { d: 'm17 3-3 6 1.5 3', key: '11697g' }],
    ['path', { d: 'M2 12h6.5L10 9', key: 'kv9z4n' }],
    ['path', { d: 'm20 10-1.5 2 1.5 2', key: '1swlpi' }],
    ['path', { d: 'M22 12h-6.5L14 15', key: '1mxi28' }],
    ['path', { d: 'm4 10 1.5 2L4 14', key: 'k9enpj' }],
    ['path', { d: 'm7 21 3-6-1.5-3', key: 'j8hb9u' }],
    ['path', { d: 'm7 3 3 6h4', key: '1otusx' }],
  ],
  'soap-dispenser-droplet': [
    ['path', { d: 'M10.5 2v4', key: '1xt6in' }],
    ['path', { d: 'M14 2H7a2 2 0 0 0-2 2', key: 'e6xig3' }],
    [
      'path',
      {
        d: 'M19.29 14.76A6.67 6.67 0 0 1 17 11a6.6 6.6 0 0 1-2.29 3.76c-1.15.92-1.71 2.04-1.71 3.19 0 2.22 1.8 4.05 4 4.05s4-1.83 4-4.05c0-1.16-.57-2.26-1.71-3.19',
        key: 'adq7uc',
      },
    ],
    ['path', { d: 'M9.607 21H6a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h7V7a1 1 0 0 0-1-1H9a1 1 0 0 0-1 1v3', key: 't9hm96' }],
  ],
  sofa: [
    ['path', { d: 'M20 9V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v3', key: '1dgpiv' }],
    [
      'path',
      {
        d: 'M2 16a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-5a2 2 0 0 0-4 0v1.5a.5.5 0 0 1-.5.5h-11a.5.5 0 0 1-.5-.5V11a2 2 0 0 0-4 0z',
        key: 'xacw8m',
      },
    ],
    ['path', { d: 'M4 18v2', key: 'jwo5n2' }],
    ['path', { d: 'M20 18v2', key: '1ar1qi' }],
    ['path', { d: 'M12 4v9', key: 'oqhhn3' }],
  ],
  'solar-panel': [
    ['path', { d: 'M11 2h2', key: 'isr7bz' }],
    ['path', { d: 'm14.28 14-4.56 8', key: '4anwcf' }],
    ['path', { d: 'm21 22-1.558-4H4.558', key: 'enk13h' }],
    ['path', { d: 'M3 10v2', key: 'w8mti9' }],
    [
      'path',
      {
        d: 'M6.245 15.04A2 2 0 0 1 8 14h12a1 1 0 0 1 .864 1.505l-3.11 5.457A2 2 0 0 1 16 22H4a1 1 0 0 1-.863-1.506z',
        key: 'pouggg',
      },
    ],
    ['path', { d: 'M7 2a4 4 0 0 1-4 4', key: '78s8of' }],
    ['path', { d: 'm8.66 7.66 1.41 1.41', key: '1vaqj8' }],
  ],
  soup: [
    [
      'path',
      { d: 'M11.248 3c.273.1.808.53.747 1.36-.05.83-.938 1.2-.989 2.02-.06.78.333 1.24.727 1.62', key: '1upgzp' },
    ],
    [
      'path',
      { d: 'M16.252 3c.268.1.794.53.745 1.36-.06.83-.923 1.2-.993 2.02-.05.78.338 1.24.725 1.62', key: '1cendu' },
    ],
    ['path', { d: 'M19.5 12 22 6', key: 'shfsr5' }],
    ['path', { d: 'M4 12a1 1 0 0 0-.99 1.133A9 9 0 0 0 12 21a9 9 0 0 0 8.99-7.867A1 1 0 0 0 20 12z', key: 'rqve5' }],
    [
      'path',
      { d: 'M6.252 3c.268.1.794.53.745 1.36-.06.83-.923 1.2-.993 2.02-.05.78.338 1.24.735 1.62', key: 'q4b97x' },
    ],
    ['path', { d: 'M7 21h10', key: '1b0cd5' }],
  ],
  space: [['path', { d: 'M22 17v1c0 .5-.5 1-1 1H3c-.5 0-1-.5-1-1v-1', key: 'lt2kga' }]],
  spade: [
    ['path', { d: 'M12 18v4', key: 'jadmvz' }],
    [
      'path',
      {
        d: 'M2 14.499a5.5 5.5 0 0 0 9.591 3.675.6.6 0 0 1 .818.001A5.5 5.5 0 0 0 22 14.5c0-2.29-1.5-4-3-5.5l-5.492-5.312a2 2 0 0 0-3-.02L5 8.999c-1.5 1.5-3 3.2-3 5.5',
        key: '1aw2pz',
      },
    ],
  ],
  sparkle: [
    [
      'path',
      {
        d: 'M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z',
        key: '1s2grr',
      },
    ],
  ],
  sparkles: [
    [
      'path',
      {
        d: 'M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z',
        key: '1s2grr',
      },
    ],
    ['path', { d: 'M20 2v4', key: '1rf3ol' }],
    ['path', { d: 'M22 4h-4', key: 'gwowj6' }],
    ['circle', { cx: '4', cy: '20', r: '2', key: '6kqj1y' }],
  ],
  speaker: [
    ['rect', { width: '16', height: '20', x: '4', y: '2', rx: '2', key: '1nb95v' }],
    ['path', { d: 'M12 6h.01', key: '1vi96p' }],
    ['circle', { cx: '12', cy: '14', r: '4', key: '1jruaj' }],
    ['path', { d: 'M12 14h.01', key: '1etili' }],
  ],
  speech: [
    [
      'path',
      {
        d: 'M8.8 20v-4.1l1.9.2a2.3 2.3 0 0 0 2.164-2.1V8.3A5.37 5.37 0 0 0 2 8.25c0 2.8.656 3.054 1 4.55a5.8 5.8 0 0 1 .029 2.758L2 20',
        key: '13su0x',
      },
    ],
    ['path', { d: 'M19.8 17.8a7.5 7.5 0 0 0 .003-10.603', key: 'yol142' }],
    ['path', { d: 'M17 15a3.5 3.5 0 0 0-.025-4.975', key: 'ssbmkc' }],
  ],
  'spell-check-2': [
    ['path', { d: 'm6 16 6-12 6 12', key: '1b4byz' }],
    ['path', { d: 'M8 12h8', key: '1wcyev' }],
    [
      'path',
      {
        d: 'M4 21c1.1 0 1.1-1 2.3-1s1.1 1 2.3 1c1.1 0 1.1-1 2.3-1 1.1 0 1.1 1 2.3 1 1.1 0 1.1-1 2.3-1 1.1 0 1.1 1 2.3 1 1.1 0 1.1-1 2.3-1',
        key: '8mdmtu',
      },
    ],
  ],
  'spell-check': [
    ['path', { d: 'm20 15-5.5 5.5L12 18', key: '6ytzne' }],
    ['path', { d: 'm4 16 6-12 5.115 10.23', key: 'fyukjg' }],
    ['path', { d: 'M6 12h8', key: '1hdiqa' }],
  ],
  'spline-pointer': [
    [
      'path',
      {
        d: 'M12.034 12.681a.498.498 0 0 1 .647-.647l9 3.5a.5.5 0 0 1-.033.943l-3.444 1.068a1 1 0 0 0-.66.66l-1.067 3.443a.5.5 0 0 1-.943.033z',
        key: 'xwnzip',
      },
    ],
    ['path', { d: 'M5 17A12 12 0 0 1 17 5', key: '1okkup' }],
    ['circle', { cx: '19', cy: '5', r: '2', key: 'mhkx31' }],
    ['circle', { cx: '5', cy: '19', r: '2', key: 'v8kfzx' }],
  ],
  spline: [
    ['circle', { cx: '19', cy: '5', r: '2', key: 'mhkx31' }],
    ['circle', { cx: '5', cy: '19', r: '2', key: 'v8kfzx' }],
    ['path', { d: 'M5 17A12 12 0 0 1 17 5', key: '1okkup' }],
  ],
  split: [
    ['path', { d: 'M16 3h5v5', key: '1806ms' }],
    ['path', { d: 'M8 3H3v5', key: '15dfkv' }],
    ['path', { d: 'M12 22v-8.3a4 4 0 0 0-1.172-2.872L3 3', key: '1qrqzj' }],
    ['path', { d: 'm15 9 6-6', key: 'ko1vev' }],
  ],
  spool: [
    [
      'path',
      {
        d: 'M17 13.44 4.442 17.082A2 2 0 0 0 4.982 21H19a2 2 0 0 0 .558-3.921l-1.115-.32A2 2 0 0 1 17 14.837V7.66',
        key: '13vns8',
      },
    ],
    [
      'path',
      {
        d: 'm7 10.56 12.558-3.642A2 2 0 0 0 19.018 3H5a2 2 0 0 0-.558 3.921l1.115.32A2 2 0 0 1 7 9.163v7.178',
        key: 's8x3u0',
      },
    ],
  ],
  'sport-shoe': [
    ['path', { d: 'm15 10.42 4.8-5.07', key: '10at9d' }],
    ['path', { d: 'M19 18h3', key: 'nnkd4d' }],
    [
      'path',
      {
        d: 'M9.5 22 21.414 9.415A2 2 0 0 0 21.2 6.4l-5.61-4.208A1 1 0 0 0 14 3v2a2 2 0 0 1-1.394 1.906L8.677 8.053A1 1 0 0 0 8 9c-.155 6.393-2.082 9-4 9a2 2 0 0 0 0 4h14',
        key: 'v410ed',
      },
    ],
  ],
  spotlight: [
    ['path', { d: 'M15.295 19.562 16 22', key: '31jsb7' }],
    ['path', { d: 'm17 16 3.758 2.098', key: '121ar7' }],
    ['path', { d: 'm19 12.5 3.026-.598', key: '19ukd3' }],
    [
      'path',
      {
        d: 'M7.61 6.3a3 3 0 0 0-3.92 1.3l-1.38 2.79a3 3 0 0 0 1.3 3.91l6.89 3.597a1 1 0 0 0 1.342-.447l3.106-6.211a1 1 0 0 0-.447-1.341z',
        key: 'lwb9l9',
      },
    ],
    ['path', { d: 'M8 9V2', key: '1xa0v7' }],
  ],
  'spray-can': [
    ['path', { d: 'm12 19 8-3', key: '16y7up' }],
    ['path', { d: 'M14 6h-2', key: '1pr126' }],
    ['path', { d: 'M18 8.172V5a1 1 0 0 0-1-1h-2a1 1 0 0 0-1 1v3.172', key: '1r136p' }],
    ['path', { d: 'm20 11-8 3', key: '1wm405' }],
    ['path', { d: 'M20 20a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2v-9a3 3 0 0 1 3-3h2a3 3 0 0 1 3 3z', key: 'tc3a90' }],
    ['path', { d: 'M4 10h.01', key: '2kveth' }],
    ['path', { d: 'M4 2h.01', key: '1dilu6' }],
    ['path', { d: 'M4 6h.01', key: 'oypzma' }],
    ['path', { d: 'M8 4h.01', key: '11ixlg' }],
    ['path', { d: 'M8 8h.01', key: '1e4136' }],
  ],
  sprout: [
    [
      'path',
      {
        d: 'M14 9.536V7a4 4 0 0 1 4-4h1.5a.5.5 0 0 1 .5.5V5a4 4 0 0 1-4 4 4 4 0 0 0-4 4c0 2 1 3 1 5a5 5 0 0 1-1 3',
        key: '139s4v',
      },
    ],
    ['path', { d: 'M4 9a5 5 0 0 1 8 4 5 5 0 0 1-8-4', key: '1dlkgp' }],
    ['path', { d: 'M5 21h14', key: '11awu3' }],
  ],
  'square-activity': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['path', { d: 'M17 12h-2l-2 5-2-10-2 5H7', key: '15hlnc' }],
  ],
  'square-arrow-down-enter': [
    ['path', { d: 'M12 3v10', key: '1n19gb' }],
    ['path', { d: 'M16 3h3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3', key: '1j78x9' }],
    ['path', { d: 'm8 9 4 4 4-4', key: 'vf92d7' }],
  ],
  'square-arrow-down-exit': [
    ['path', { d: 'M12 11v10', key: 'zsqugz' }],
    ['path', { d: 'M17.67 21H19a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h1.33', key: '1d7gze' }],
    ['path', { d: 'm8 17 4 4 4-4', key: '1ul180' }],
  ],
  'square-arrow-down-left-enter': [
    ['path', { d: 'M11 7v6h6', key: '1bo6h2' }],
    ['path', { d: 'm20 4-9 9', key: 'yx4lrg' }],
    ['path', { d: 'M21 8.67V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h10.33', key: 'onhas4' }],
  ],
  'square-arrow-down-left-exit': [
    ['path', { d: 'M13 21h6a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v6', key: '14qz4y' }],
    ['path', { d: 'm3 21 9-9', key: '1jfql5' }],
    ['path', { d: 'M9 21H3v-6', key: 'wtvkvv' }],
  ],
  'square-arrow-down-left': [
    ['path', { d: 'M15 15H9l6-6', key: '1w52wt' }],
    ['path', { d: 'M9 15V9', key: '1kwqze' }],
    ['rect', { x: '3', y: '3', width: '18', height: '18', rx: '2', key: 'h1oib' }],
  ],
  'square-arrow-down-right-enter': [
    ['path', { d: 'M13 7v6H7', key: '1kunrb' }],
    ['path', { d: 'm4 4 9 9', key: '1kc43r' }],
    ['path', { d: 'M8.67 3H19a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8.67', key: 'ni1i3l' }],
  ],
  'square-arrow-down-right-exit': [
    ['path', { d: 'M21 11V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h6', key: '14rsvq' }],
    ['path', { d: 'm21 21-9-9', key: '1et2py' }],
    ['path', { d: 'M21 15v6h-6', key: '1jko0i' }],
  ],
  'square-arrow-down-right': [
    ['path', { d: 'M15 15 9 9', key: 'qb9ybb' }],
    ['path', { d: 'M9 15h6V9', key: '1wezwn' }],
    ['rect', { x: '3', y: '3', width: '18', height: '18', rx: '2', key: 'h1oib' }],
  ],
  'square-arrow-down': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['path', { d: 'M12 8v8', key: 'napkw2' }],
    ['path', { d: 'm8 12 4 4 4-4', key: 'k98ssh' }],
  ],
  'square-arrow-left-enter': [
    ['path', { d: 'm15 8-4 4 4 4', key: '1q36vk' }],
    ['path', { d: 'M21 12H11', key: 'wd7e0v' }],
    ['path', { d: 'M21 16v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v3', key: '1884qu' }],
  ],
  'square-arrow-left-exit': [
    ['path', { d: 'M13 12H3', key: '6sqtn1' }],
    ['path', { d: 'M3 17.67V19a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v1.33', key: 'nlpasp' }],
    ['path', { d: 'm7 8-4 4 4 4', key: 'o5hrat' }],
  ],
  'square-arrow-left': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['path', { d: 'm12 8-4 4 4 4', key: '15vm53' }],
    ['path', { d: 'M16 12H8', key: '1fr5h0' }],
  ],
  'square-arrow-right-enter': [
    ['path', { d: 'M3 12h10', key: '2cagby' }],
    ['path', { d: 'M3 8V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-3', key: '1bqs5q' }],
    ['path', { d: 'm9 16 4-4-4-4', key: '18tmfs' }],
  ],
  'square-arrow-right-exit': [
    ['path', { d: 'M11 12h10', key: '1438ji' }],
    ['path', { d: 'm17 16 4-4-4-4', key: 'iin4zf' }],
    ['path', { d: 'M21 6.33V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-1.33', key: '1sn4uo' }],
  ],
  'square-arrow-right': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['path', { d: 'M8 12h8', key: '1wcyev' }],
    ['path', { d: 'm12 16 4-4-4-4', key: '1i9zcv' }],
  ],
  'square-arrow-up-enter': [
    ['path', { d: 'M12 21V11', key: 'qleqzl' }],
    ['path', { d: 'm16 15-4-4-4 4', key: 'oobrdl' }],
    ['path', { d: 'M8 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-3', key: 'e25awq' }],
  ],
  'square-arrow-up-exit': [
    ['path', { d: 'M12 13V3', key: '1lu838' }],
    ['path', { d: 'm16 7-4-4-4 4', key: 'e01owa' }],
    ['path', { d: 'M6.33 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2h-1.33', key: '18bhp8' }],
  ],
  'square-arrow-up-left-enter': [
    ['path', { d: 'M15.33 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10.33', key: '190y6w' }],
    ['path', { d: 'M17 11h-6v6', key: 'kz3xz6' }],
    ['path', { d: 'm20 20-9-9', key: '1m8bb4' }],
  ],
  'square-arrow-up-left-exit': [
    ['path', { d: 'M13 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-6', key: '14mv1t' }],
    ['path', { d: 'm3 3 9 9', key: 'rks13r' }],
    ['path', { d: 'M3 9V3h6', key: 'ira0h2' }],
  ],
  'square-arrow-up-left': [
    ['path', { d: 'M15 15 9 9', key: 'qb9ybb' }],
    ['path', { d: 'M9 15V9h6', key: '1pdr5l' }],
    ['rect', { x: '3', y: '3', width: '18', height: '18', rx: '2', key: 'h1oib' }],
  ],
  'square-arrow-up-right-enter': [
    ['path', { d: 'M13 17v-6H7', key: 'pfq2xt' }],
    ['path', { d: 'M3 15.33V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H8.67', key: 'zm4f98' }],
    ['path', { d: 'm4 20 9-9', key: '1xm7pt' }],
  ],
  'square-arrow-up-right-exit': [
    ['path', { d: 'M21 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h6', key: 'y09zxi' }],
    ['path', { d: 'm21 3-9 9', key: 'mpx6sq' }],
    ['path', { d: 'M15 3h6v6', key: '1q9fwt' }],
  ],
  'square-arrow-up-right': [
    ['path', { d: 'M15 15V9H9', key: 'vxyd2h' }],
    ['path', { d: 'm9 15 6-6', key: '1ygkhp' }],
    ['rect', { x: '3', y: '3', width: '18', height: '18', rx: '2', key: 'h1oib' }],
  ],
  'square-arrow-up': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['path', { d: 'm16 12-4-4-4 4', key: '177agl' }],
    ['path', { d: 'M12 16V8', key: '1sbj14' }],
  ],
  'square-asterisk': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['path', { d: 'M12 8v8', key: 'napkw2' }],
    ['path', { d: 'm8.5 14 7-4', key: '12hpby' }],
    ['path', { d: 'm8.5 10 7 4', key: 'wwy2dy' }],
  ],
  'square-axis-dashed-horizontal': [
    ['path', { d: 'M10 12H8', key: 's88cx1' }],
    ['path', { d: 'M16 12h-2', key: '10asgb' }],
    ['path', { d: 'M21 16v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-3', key: '14rx03' }],
    ['path', { d: 'M21 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v3', key: '14bfxa' }],
    ['path', { d: 'M22 12h-2', key: '14jgyd' }],
    ['path', { d: 'M4 12H2', key: 'rhcxmi' }],
  ],
  'square-axis-dashed-vertical': [
    ['path', { d: 'M12 14v2', key: '8jcxud' }],
    ['path', { d: 'M12 20v2', key: '1lh1kg' }],
    ['path', { d: 'M12 2v2', key: 'tus03m' }],
    ['path', { d: 'M12 8v2', key: '1woqiv' }],
    ['path', { d: 'M16 3h3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-3', key: 'saxlbk' }],
    ['path', { d: 'M8 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h3', key: 'l2me9w' }],
  ],
  'square-axis-horizontal': [
    ['path', { d: 'M21 16v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-3', key: '14rx03' }],
    ['path', { d: 'M21 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v3', key: '14bfxa' }],
    ['path', { d: 'M22 12H2', key: 'v4uh5a' }],
  ],
  'square-axis-vertical': [
    ['path', { d: 'M12 2v20', key: 't6zp3m' }],
    ['path', { d: 'M16 3h3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-3', key: 'saxlbk' }],
    ['path', { d: 'M8 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h3', key: 'l2me9w' }],
  ],
  'square-bookmark': [
    [
      'path',
      {
        d: 'M11 3v7.751a.25.25 0 0 0 .407.195l2.28-1.834a.5.5 0 0 1 .627 0l2.28 1.834a.25.25 0 0 0 .406-.195V3',
        key: 'acb9q9',
      },
    ],
    ['rect', { x: '3', y: '3', width: '18', height: '18', rx: '2', key: 'h1oib' }],
  ],
  'square-bottom-dashed-scissors': [
    ['path', { d: 'M14 21h1', key: 'v9vybs' }],
    ['path', { d: 'm17 17-2.18-2.18', key: '1y7dt1' }],
    ['path', { d: 'M5 21a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2', key: 'as5y1o' }],
    ['path', { d: 'M9 21h1', key: '15o7lz' }],
    ['path', { d: 'M9.56 14.44 17 7', key: 'ue8l15' }],
    ['path', { d: 'M9.56 9.56 12 12', key: 'rml9qv' }],
    ['circle', { cx: '8.5', cy: '15.5', r: '1.5', key: '12hfy1' }],
    ['circle', { cx: '8.5', cy: '8.5', r: '1.5', key: 'cn5opk' }],
  ],
  'square-chart-gantt': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['path', { d: 'M9 8h7', key: 'kbo1nt' }],
    ['path', { d: 'M8 12h6', key: 'ikassy' }],
    ['path', { d: 'M11 16h5', key: 'oq65wt' }],
  ],
  'square-check-big': [
    ['path', { d: 'M21 10.656V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h12.344', key: '2acyp4' }],
    ['path', { d: 'm9 11 3 3L22 4', key: '1pflzl' }],
  ],
  'square-check': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['path', { d: 'm16 9-5.5 5.5L8 12', key: 'xofnsj' }],
  ],
  'square-chevron-down': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['path', { d: 'm16 10-4 4-4-4', key: '894hmk' }],
  ],
  'square-chevron-left': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['path', { d: 'm14 16-4-4 4-4', key: 'ojs7w8' }],
  ],
  'square-chevron-right': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['path', { d: 'm10 8 4 4-4 4', key: '1wy4r4' }],
  ],
  'square-chevron-up': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['path', { d: 'm8 14 4-4 4 4', key: 'fy2ptz' }],
  ],
  'square-chevrons-down': [
    ['path', { d: 'm9 14 3 3 3-3', key: '1vlpn6' }],
    ['path', { d: 'm9 8 3 3 3-3', key: '1tef8f' }],
    ['rect', { x: '3', y: '3', width: '18', height: '18', rx: '2', key: 'h1oib' }],
  ],
  'square-chevrons-left': [
    ['path', { d: 'm10 9-3 3 3 3', key: '1oro0q' }],
    ['path', { d: 'm16 9-3 3 3 3', key: '1p0und' }],
    ['rect', { x: '3', y: '3', width: '18', height: '18', rx: '2', key: 'h1oib' }],
  ],
  'square-chevrons-right': [
    ['path', { d: 'm14 15 3-3-3-3', key: 'bz13h7' }],
    ['path', { d: 'm8 15 3-3-3-3', key: '1l0zh6' }],
    ['rect', { x: '3', y: '3', width: '18', height: '18', rx: '2', key: 'h1oib' }],
  ],
  'square-chevrons-up': [
    ['path', { d: 'm15 10-3-3-3 3', key: '1xozng' }],
    ['path', { d: 'm15 16-3-3-3 3', key: '18k5mb' }],
    ['rect', { x: '3', y: '3', width: '18', height: '18', rx: '2', key: 'h1oib' }],
  ],
  'square-code': [
    ['path', { d: 'm10 9-3 3 3 3', key: '1oro0q' }],
    ['path', { d: 'm14 15 3-3-3-3', key: 'bz13h7' }],
    ['rect', { x: '3', y: '3', width: '18', height: '18', rx: '2', key: 'h1oib' }],
  ],
  'square-dashed-bottom-code': [
    ['path', { d: 'M10 9.5 8 12l2 2.5', key: '3mjy60' }],
    ['path', { d: 'M14 21h1', key: 'v9vybs' }],
    ['path', { d: 'm14 9.5 2 2.5-2 2.5', key: '1bir2l' }],
    ['path', { d: 'M5 21a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2', key: 'as5y1o' }],
    ['path', { d: 'M9 21h1', key: '15o7lz' }],
  ],
  'square-dashed-bottom': [
    ['path', { d: 'M5 21a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2', key: 'as5y1o' }],
    ['path', { d: 'M9 21h1', key: '15o7lz' }],
    ['path', { d: 'M14 21h1', key: 'v9vybs' }],
  ],
  'square-dashed-kanban': [
    ['path', { d: 'M8 7v7', key: '1x2jlm' }],
    ['path', { d: 'M12 7v4', key: 'xawao1' }],
    ['path', { d: 'M16 7v9', key: '1hp2iy' }],
    ['path', { d: 'M5 3a2 2 0 0 0-2 2', key: 'y57alp' }],
    ['path', { d: 'M9 3h1', key: '1yesri' }],
    ['path', { d: 'M14 3h1', key: '1ec4yj' }],
    ['path', { d: 'M19 3a2 2 0 0 1 2 2', key: '18rm91' }],
    ['path', { d: 'M21 9v1', key: 'mxsmne' }],
    ['path', { d: 'M21 14v1', key: '169vum' }],
    ['path', { d: 'M21 19a2 2 0 0 1-2 2', key: '1j7049' }],
    ['path', { d: 'M14 21h1', key: 'v9vybs' }],
    ['path', { d: 'M9 21h1', key: '15o7lz' }],
    ['path', { d: 'M5 21a2 2 0 0 1-2-2', key: 'sbafld' }],
    ['path', { d: 'M3 14v1', key: 'vnatye' }],
    ['path', { d: 'M3 9v1', key: '1r0deq' }],
  ],
  'square-dashed-mouse-pointer': [
    [
      'path',
      {
        d: 'M12.034 12.681a.498.498 0 0 1 .647-.647l9 3.5a.5.5 0 0 1-.033.943l-3.444 1.068a1 1 0 0 0-.66.66l-1.067 3.443a.5.5 0 0 1-.943.033z',
        key: 'xwnzip',
      },
    ],
    ['path', { d: 'M5 3a2 2 0 0 0-2 2', key: 'y57alp' }],
    ['path', { d: 'M19 3a2 2 0 0 1 2 2', key: '18rm91' }],
    ['path', { d: 'M5 21a2 2 0 0 1-2-2', key: 'sbafld' }],
    ['path', { d: 'M9 3h1', key: '1yesri' }],
    ['path', { d: 'M9 21h2', key: '1qve2z' }],
    ['path', { d: 'M14 3h1', key: '1ec4yj' }],
    ['path', { d: 'M3 9v1', key: '1r0deq' }],
    ['path', { d: 'M21 9v2', key: 'p14lih' }],
    ['path', { d: 'M3 14v1', key: 'vnatye' }],
  ],
  'square-dashed-plus': [
    ['path', { d: 'M5 3a2 2 0 0 0-2 2', key: 'y57alp' }],
    ['path', { d: 'M19 3a2 2 0 0 1 2 2', key: '18rm91' }],
    ['path', { d: 'M21 19a2 2 0 0 1-2 2', key: '1j7049' }],
    ['path', { d: 'M5 21a2 2 0 0 1-2-2', key: 'sbafld' }],
    ['path', { d: 'M9 3h1', key: '1yesri' }],
    ['path', { d: 'M9 21h1', key: '15o7lz' }],
    ['path', { d: 'M14 3h1', key: '1ec4yj' }],
    ['path', { d: 'M14 21h1', key: 'v9vybs' }],
    ['path', { d: 'M3 9v1', key: '1r0deq' }],
    ['path', { d: 'M21 9v1', key: 'mxsmne' }],
    ['path', { d: 'M3 14v1', key: 'vnatye' }],
    ['path', { d: 'M21 14v1', key: '169vum' }],
    ['path', { d: 'M8 12h8', key: '1wcyev' }],
    ['path', { d: 'M12 8v8', key: 'napkw2' }],
  ],
  'square-dashed-search': [
    ['path', { d: 'M14 3h1', key: '1ec4yj' }],
    ['path', { d: 'M19 3a2 2 0 0 1 2 2', key: '18rm91' }],
    ['path', { d: 'm21 21-1.875-1.875', key: '15w3v3' }],
    ['path', { d: 'M21 9v1', key: 'mxsmne' }],
    ['path', { d: 'M3 14v1', key: 'vnatye' }],
    ['path', { d: 'M3 9v1', key: '1r0deq' }],
    ['path', { d: 'M5 21a2 2 0 0 1-2-2', key: 'sbafld' }],
    ['path', { d: 'M5 3a2 2 0 0 0-2 2', key: 'y57alp' }],
    ['path', { d: 'M9 21h1', key: '15o7lz' }],
    ['path', { d: 'M9 3h1', key: '1yesri' }],
    ['circle', { cx: '17', cy: '17', r: '3', key: '18b49y' }],
  ],
  'square-dashed-text': [
    ['path', { d: 'M14 21h1', key: 'v9vybs' }],
    ['path', { d: 'M14 3h1', key: '1ec4yj' }],
    ['path', { d: 'M19 3a2 2 0 0 1 2 2', key: '18rm91' }],
    ['path', { d: 'M21 14v1', key: '169vum' }],
    ['path', { d: 'M21 19a2 2 0 0 1-2 2', key: '1j7049' }],
    ['path', { d: 'M21 9v1', key: 'mxsmne' }],
    ['path', { d: 'M3 14v1', key: 'vnatye' }],
    ['path', { d: 'M3 9v1', key: '1r0deq' }],
    ['path', { d: 'M5 21a2 2 0 0 1-2-2', key: 'sbafld' }],
    ['path', { d: 'M5 3a2 2 0 0 0-2 2', key: 'y57alp' }],
    ['path', { d: 'M7 12h10', key: 'b7w52i' }],
    ['path', { d: 'M7 16h6', key: '1vyc9m' }],
    ['path', { d: 'M7 8h8', key: '1jbsf9' }],
    ['path', { d: 'M9 21h1', key: '15o7lz' }],
    ['path', { d: 'M9 3h1', key: '1yesri' }],
  ],
  'square-dashed-top-solid': [
    ['path', { d: 'M14 21h1', key: 'v9vybs' }],
    ['path', { d: 'M21 14v1', key: '169vum' }],
    ['path', { d: 'M21 19a2 2 0 0 1-2 2', key: '1j7049' }],
    ['path', { d: 'M21 9v1', key: 'mxsmne' }],
    ['path', { d: 'M3 14v1', key: 'vnatye' }],
    ['path', { d: 'M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2', key: '89voep' }],
    ['path', { d: 'M3 9v1', key: '1r0deq' }],
    ['path', { d: 'M5 21a2 2 0 0 1-2-2', key: 'sbafld' }],
    ['path', { d: 'M9 21h1', key: '15o7lz' }],
  ],
  'square-dashed-x-corner': [
    ['path', { d: 'M14 3h1', key: '1ec4yj' }],
    ['path', { d: 'm16 16 5 5', key: '8tpb07' }],
    ['path', { d: 'M19 3a2 2 0 0 1 2 2', key: '18rm91' }],
    ['path', { d: 'm21 16-5 5', key: 'kplof2' }],
    ['path', { d: 'M21 9v1', key: 'mxsmne' }],
    ['path', { d: 'M3 14v1', key: 'vnatye' }],
    ['path', { d: 'M3 9v1', key: '1r0deq' }],
    ['path', { d: 'M5 21a2 2 0 0 1-2-2', key: 'sbafld' }],
    ['path', { d: 'M5 3a2 2 0 0 0-2 2', key: 'y57alp' }],
    ['path', { d: 'M9 21h1', key: '15o7lz' }],
    ['path', { d: 'M9 3h1', key: '1yesri' }],
  ],
  'square-dashed-x': [
    ['path', { d: 'M14 21h1', key: 'v9vybs' }],
    ['path', { d: 'M14 3h1', key: '1ec4yj' }],
    ['path', { d: 'M19 3a2 2 0 0 1 2 2', key: '18rm91' }],
    ['path', { d: 'M21 14v1', key: '169vum' }],
    ['path', { d: 'M21 19a2 2 0 0 1-2 2', key: '1j7049' }],
    ['path', { d: 'M21 9v1', key: 'mxsmne' }],
    ['path', { d: 'M3 14v1', key: 'vnatye' }],
    ['path', { d: 'M3 9v1', key: '1r0deq' }],
    ['path', { d: 'M5 21a2 2 0 0 1-2-2', key: 'sbafld' }],
    ['path', { d: 'M5 3a2 2 0 0 0-2 2', key: 'y57alp' }],
    ['path', { d: 'm9 15 6-6', key: '1ygkhp' }],
    ['path', { d: 'M9 21h1', key: '15o7lz' }],
    ['path', { d: 'M9 3h1', key: '1yesri' }],
    ['path', { d: 'm9 9 6 6', key: 'z0biqf' }],
  ],
  'square-dashed': [
    ['path', { d: 'M5 3a2 2 0 0 0-2 2', key: 'y57alp' }],
    ['path', { d: 'M19 3a2 2 0 0 1 2 2', key: '18rm91' }],
    ['path', { d: 'M21 19a2 2 0 0 1-2 2', key: '1j7049' }],
    ['path', { d: 'M5 21a2 2 0 0 1-2-2', key: 'sbafld' }],
    ['path', { d: 'M9 3h1', key: '1yesri' }],
    ['path', { d: 'M9 21h1', key: '15o7lz' }],
    ['path', { d: 'M14 3h1', key: '1ec4yj' }],
    ['path', { d: 'M14 21h1', key: 'v9vybs' }],
    ['path', { d: 'M3 9v1', key: '1r0deq' }],
    ['path', { d: 'M21 9v1', key: 'mxsmne' }],
    ['path', { d: 'M3 14v1', key: 'vnatye' }],
    ['path', { d: 'M21 14v1', key: '169vum' }],
  ],
  'square-dimensions': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['path', { d: 'M12 7H7v5', key: 'ow32kf' }],
    ['path', { d: 'M12 17h5v-5', key: '1biuiz' }],
  ],
  'square-divide': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', ry: '2', key: '1m3agn' }],
    ['line', { x1: '8', x2: '16', y1: '12', y2: '12', key: '1jonct' }],
    ['line', { x1: '12', x2: '12', y1: '16', y2: '16', key: 'aqc6ln' }],
    ['line', { x1: '12', x2: '12', y1: '8', y2: '8', key: '1mkcni' }],
  ],
  'square-dot': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['circle', { cx: '12', cy: '12', r: '1', key: '41hilf' }],
  ],
  'square-equal': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['path', { d: 'M7 10h10', key: '1101jm' }],
    ['path', { d: 'M7 14h10', key: '1mhdw3' }],
  ],
  'square-exclamation-point': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['line', { x1: '12', x2: '12', y1: '8', y2: '12', key: '1pkeuh' }],
    ['line', { x1: '12', x2: '12.01', y1: '16', y2: '16', key: '4dfq90' }],
  ],
  'square-function': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', ry: '2', key: '1m3agn' }],
    ['path', { d: 'M9 17c2 0 2.8-1 2.8-2.8V10c0-2 1-3.3 3.2-3', key: 'm1af9g' }],
    ['path', { d: 'M9 11.2h5.7', key: '3zgcl2' }],
  ],
  'square-kanban-plus': [
    ['path', { d: 'M12 7v4', key: 'xawao1' }],
    ['path', { d: 'M12.354 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v7.354', key: 'douawo' }],
    ['path', { d: 'M15 18h6', key: '3b3c90' }],
    ['path', { d: 'M16 7v4.536', key: 'ywnmwr' }],
    ['path', { d: 'M18 21v-6', key: '19ny4e' }],
    ['path', { d: 'M8 7v7', key: '1x2jlm' }],
  ],
  'square-kanban': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['path', { d: 'M8 7v7', key: '1x2jlm' }],
    ['path', { d: 'M12 7v4', key: 'xawao1' }],
    ['path', { d: 'M16 7v9', key: '1hp2iy' }],
  ],
  'square-letter-a': [
    ['path', { d: 'm8 16 3.453-7.648a.6.6 0 0 1 1.094 0L16 16', key: '26tkhz' }],
    ['path', { d: 'M15 14H9', key: 'u4f7rb' }],
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
  ],
  'square-letter-b': [
    [
      'path',
      {
        d: 'M9 12h4.846a2.24 2.24 0 0 1 1.523.586 2 2 0 0 1 .001 2.828 2.24 2.24 0 0 1-1.524.586H9.5a.5.5 0 0 1-.5-.5v-7a.5.5 0 0 1 .5-.5H13a2 2 0 0 1 0 4',
        key: '64e4qj',
      },
    ],
    ['rect', { x: '3', y: '3', width: '18', height: '18', rx: '2', key: 'h1oib' }],
  ],
  'square-letter-c': [
    ['path', { d: 'M15 9.354a4 4 0 1 0 0 5.292', key: '8xfhbo' }],
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
  ],
  'square-letter-d': [
    ['path', { d: 'M12 8a4 4 0 0 1 0 8H9.412A.41.41 0 0 1 9 15.588V8.412A.41.41 0 0 1 9.412 8z', key: 'h6f8jz' }],
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
  ],
  'square-letter-e': [
    ['path', { d: 'M15 8H9.5a.5.5 0 0 0-.5.5v7a.5.5 0 0 0 .5.5H15', key: '1qch15' }],
    ['path', { d: 'M9 12h4', key: 'wrur8x' }],
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
  ],
  'square-letter-f': [
    ['path', { d: 'M9 16V8.5a.5.5 0 0 1 .5-.5H15', key: '14bvk2' }],
    ['path', { d: 'M9 12h4', key: 'wrur8x' }],
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
  ],
  'square-letter-g': [
    ['path', { d: 'M12.5 12H15v2.268a.88.88 0 0 1-.263.65A4 4 0 1 1 12 8h2.5', key: 'albcz8' }],
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
  ],
  'square-letter-h': [
    ['path', { d: 'M9 16V8', key: 'ydmt1j' }],
    ['path', { d: 'M15 16V8', key: '1pg9zw' }],
    ['path', { d: 'M9 12h6', key: '1c52cq' }],
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
  ],
  'square-letter-i': [
    ['path', { d: 'M12 16V8', key: '1sbj14' }],
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
  ],
  'square-letter-j': [
    ['path', { d: 'M14 8v5.5a1 1 0 0 1-5 0V13', key: '1okwy3' }],
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
  ],
  'square-letter-k': [
    ['path', { d: 'M9 16V8', key: 'ydmt1j' }],
    ['path', { d: 'm11 12 4 4', key: '12i9ze' }],
    ['path', { d: 'm15 8-6 6', key: 'r7kjba' }],
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
  ],
  'square-letter-l': [
    ['path', { d: 'M9 8v7.5a.5.5 0 0 0 .5.5H15', key: 'oor4up' }],
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
  ],
  'square-letter-m': [
    [
      'path',
      { d: 'M8 16.001v-7.5a.5.5 0 0 1 .9-.3l2.7 3.599a.5.5 0 0 0 .8 0l2.7-3.6a.5.5 0 0 1 .9.3v7.501', key: '1triz2' },
    ],
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
  ],
  'square-letter-n': [
    ['path', { d: 'M9 16V8.576a.496.496 0 0 1 .937-.243l4.126 7.43A.496.496 0 0 0 15 15.52V8', key: '197qqd' }],
    ['rect', { x: '3', y: '3', width: '18', height: '18', rx: '2', key: 'h1oib' }],
  ],
  'square-letter-o': [
    ['circle', { cx: '12', cy: '12', r: '4', key: '4exip2' }],
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
  ],
  'square-letter-p-off': [
    ['path', { d: 'M12 12h1a2 2 0 0 0 0-4H9.5a.5.5 0 0 0-.5.5V9', key: 'c52rfz' }],
    ['path', { d: 'M15.343 21H5a2 2 0 0 1-2-2V8.657', key: '1b9a4u' }],
    ['path', { d: 'M22 22 2 2', key: '1r8tn9' }],
    ['path', { d: 'M3.586 3.586A2 2 0 0 1 5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-.586 1.414', key: '1tb33x' }],
    ['path', { d: 'M9 14.657V16', key: '16yar1' }],
  ],
  'square-letter-p': [
    ['path', { d: 'M9 12h4a2 2 0 0 0 0-4H9.5a.5.5 0 0 0-.5.5V16', key: '15uh3t' }],
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
  ],
  'square-letter-q': [
    ['circle', { cx: '12', cy: '12', r: '4', key: '4exip2' }],
    ['path', { d: 'm16 16-2.5-2.5', key: 'fmqegn' }],
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
  ],
  'square-letter-r': [
    ['path', { d: 'm11 12 4 4', key: '12i9ze' }],
    ['path', { d: 'M9 12h4a2 2 0 0 0 0-4H9.5a.5.5 0 0 0-.5.5V16', key: '15uh3t' }],
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
  ],
  'square-letter-s': [
    ['path', { d: 'M14.5 8H11a2 2 0 1 0 0 4h2a2 2 0 1 1 0 4H9', key: '86vaur' }],
    ['rect', { x: '3', y: '3', width: '18', height: '18', rx: '2', key: 'h1oib' }],
  ],
  'square-letter-t': [
    ['path', { d: 'M12 16V8', key: '1sbj14' }],
    ['path', { d: 'M9 8h6', key: '209ih4' }],
    ['rect', { x: '3', y: '3', width: '18', height: '18', rx: '2', key: 'h1oib' }],
  ],
  'square-letter-u': [
    ['path', { d: 'M15 8v5a3 3 0 1 1-6 0V8', key: '17gkvj' }],
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
  ],
  'square-letter-v': [
    ['path', { d: 'm9 8 2.525 7.66a.5.5 0 0 0 .95 0L15 8', key: '1arqi6' }],
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
  ],
  'square-letter-w': [
    [
      'path',
      {
        d: 'm16 8-1.591 7.598a.497.497 0 0 1-.97.038l-.96-3.276a.5.5 0 0 0-.959 0l-.96 3.276a.496.496 0 0 1-.969-.038L8 8',
        key: '1v78ba',
      },
    ],
    ['rect', { x: '3', y: '3', width: '18', height: '18', rx: '2', key: 'h1oib' }],
  ],
  'square-letter-x': [
    ['path', { d: 'm9 16 6-8', key: '1u7o9k' }],
    ['path', { d: 'm9 8 6 8', key: '1csz0j' }],
    ['rect', { x: '3', y: '3', width: '18', height: '18', rx: '2', key: 'h1oib' }],
  ],
  'square-letter-y': [
    ['path', { d: 'm9 8 3 4 3-4', key: '1ydu8c' }],
    ['path', { d: 'M12 12v4', key: 'tww15h' }],
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
  ],
  'square-letter-z': [
    ['path', { d: 'M9 8h5.501a.5.5 0 0 1 .37.836L9.13 15.164A.5.5 0 0 0 9.5 16H15', key: 'hctxk0' }],
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
  ],
  'square-library': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['path', { d: 'M7 7v10', key: 'd5nglc' }],
    ['path', { d: 'M11 7v10', key: 'pptsnr' }],
    ['path', { d: 'm15 7 2 10', key: '1m7qm5' }],
  ],
  'square-list': [
    ['rect', { x: '3', y: '3', width: '18', height: '18', rx: '2', key: 'h1oib' }],
    ['path', { d: 'M12 12h4', key: 'w5xkqz' }],
    ['path', { d: 'M12 16h4', key: 'n85exb' }],
    ['path', { d: 'M12 8h4', key: '1uierf' }],
    ['path', { d: 'M8 12h.01', key: 'czm47f' }],
    ['path', { d: 'M8 16h.01', key: '18s6g9' }],
    ['path', { d: 'M8 8h.01', key: '1e4136' }],
  ],
  'square-menu': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['path', { d: 'M7 8h10', key: '1jw688' }],
    ['path', { d: 'M7 12h10', key: 'b7w52i' }],
    ['path', { d: 'M7 16h10', key: 'wp8him' }],
  ],
  'square-minus': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['path', { d: 'M8 12h8', key: '1wcyev' }],
  ],
  'square-mouse-pointer': [
    [
      'path',
      {
        d: 'M12.034 12.681a.498.498 0 0 1 .647-.647l9 3.5a.5.5 0 0 1-.033.943l-3.444 1.068a1 1 0 0 0-.66.66l-1.067 3.443a.5.5 0 0 1-.943.033z',
        key: 'xwnzip',
      },
    ],
    ['path', { d: 'M21 11V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h6', key: '14rsvq' }],
  ],
  'square-off': [
    ['path', { d: 'M20.4 20.4a2 2 0 0 1-1.4.6H5a2 2 0 0 1-2-2V5a2 2 0 0 1 .59-1.41', key: '1573e4' }],
    ['path', { d: 'M21 15.3V5a2 2 0 0 0-2-2H8.7', key: 'u9jkxi' }],
    ['path', { d: 'M22 22 2 2', key: '1r8tn9' }],
  ],
  'square-padding-bottom': [
    ['rect', { x: '3', y: '3', width: '18', height: '18', rx: '2', key: 'h1oib' }],
    ['path', { d: 'M8 17h8', key: 'wh5c61' }],
  ],
  'square-padding-horizontal': [
    ['rect', { x: '3', y: '3', width: '18', height: '18', rx: '2', key: 'h1oib' }],
    ['path', { d: 'M17 16V8', key: '13fiq6' }],
    ['path', { d: 'M7 16V8', key: 'meid6x' }],
  ],
  'square-padding-left': [
    ['rect', { x: '3', y: '3', width: '18', height: '18', rx: '2', key: 'h1oib' }],
    ['path', { d: 'M7 16V8', key: 'meid6x' }],
  ],
  'square-padding-right': [
    ['rect', { x: '3', y: '3', width: '18', height: '18', rx: '2', key: 'h1oib' }],
    ['path', { d: 'M17 16V8', key: '13fiq6' }],
  ],
  'square-padding-top': [
    ['rect', { x: '3', y: '3', width: '18', height: '18', rx: '2', key: 'h1oib' }],
    ['path', { d: 'M8 7h8', key: 'i86dvs' }],
  ],
  'square-padding-vertical': [
    ['rect', { x: '3', y: '3', width: '18', height: '18', rx: '2', key: 'h1oib' }],
    ['path', { d: 'M8 17h8', key: 'wh5c61' }],
    ['path', { d: 'M8 7h8', key: 'i86dvs' }],
  ],
  'square-padding': [
    ['rect', { x: '3', y: '3', width: '18', height: '18', rx: '2', key: 'h1oib' }],
    ['path', { d: 'M14 17h-4', key: '1vipgj' }],
    ['path', { d: 'M14 7h-4', key: 'lfj1qs' }],
    ['path', { d: 'M17 14v-4', key: '7qxlkr' }],
    ['path', { d: 'M7 14v-4', key: '1upvtr' }],
  ],
  'square-pause': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['line', { x1: '10', x2: '10', y1: '15', y2: '9', key: 'c1nkhi' }],
    ['line', { x1: '14', x2: '14', y1: '15', y2: '9', key: 'h65svq' }],
  ],
  'square-pen': [
    ['path', { d: 'M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7', key: '1m0v6g' }],
    [
      'path',
      {
        d: 'M18.375 2.625a1 1 0 0 1 3 3l-9.013 9.014a2 2 0 0 1-.853.505l-2.873.84a.5.5 0 0 1-.62-.62l.84-2.873a2 2 0 0 1 .506-.852z',
        key: 'ohrbg2',
      },
    ],
  ],
  'square-percent': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['path', { d: 'm15 9-6 6', key: '1uzhvr' }],
    ['path', { d: 'M9 9h.01', key: '1q5me6' }],
    ['path', { d: 'M15 15h.01', key: 'lqbp3k' }],
  ],
  'square-pi': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['path', { d: 'M7 7h10', key: 'udp07y' }],
    ['path', { d: 'M10 7v10', key: 'i1d9ee' }],
    ['path', { d: 'M16 17a2 2 0 0 1-2-2V7', key: 'ftwdc7' }],
  ],
  'square-pilcrow': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['path', { d: 'M12 12H9.5a2.5 2.5 0 0 1 0-5H17', key: '1l9586' }],
    ['path', { d: 'M12 7v10', key: 'jspqdw' }],
    ['path', { d: 'M16 7v10', key: 'lavkr4' }],
  ],
  'square-play': [
    ['rect', { x: '3', y: '3', width: '18', height: '18', rx: '2', key: 'h1oib' }],
    [
      'path',
      {
        d: 'M9 9.003a1 1 0 0 1 1.517-.859l4.997 2.997a1 1 0 0 1 0 1.718l-4.997 2.997A1 1 0 0 1 9 14.996z',
        key: 'kmsa83',
      },
    ],
  ],
  'square-plus-corner': [
    ['path', { d: 'M12.354 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v7.354', key: 'douawo' }],
    ['path', { d: 'M15 18h6', key: '3b3c90' }],
    ['path', { d: 'M18 15v6', key: '9wciyi' }],
  ],
  'square-plus': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['path', { d: 'M8 12h8', key: '1wcyev' }],
    ['path', { d: 'M12 8v8', key: 'napkw2' }],
  ],
  'square-power': [
    ['path', { d: 'M12 7v4', key: 'xawao1' }],
    ['path', { d: 'M7.998 9.003a5 5 0 1 0 8-.005', key: '1pek45' }],
    ['rect', { x: '3', y: '3', width: '18', height: '18', rx: '2', key: 'h1oib' }],
  ],
  'square-radical': [
    ['path', { d: 'M7 12h2l2 5 2-10h4', key: '1fxv6h' }],
    ['rect', { x: '3', y: '3', width: '18', height: '18', rx: '2', key: 'h1oib' }],
  ],
  'square-round-corner': [
    ['path', { d: 'M21 11a8 8 0 0 0-8-8', key: '1lxwo5' }],
    ['path', { d: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4', key: '1dv2y5' }],
  ],
  'square-scissors': [
    ['path', { d: 'm17 17-2.18-2.18', key: '1y7dt1' }],
    ['path', { d: 'M9.56 14.44 17 7', key: 'ue8l15' }],
    ['path', { d: 'M9.56 9.56 12 12', key: 'rml9qv' }],
    ['circle', { cx: '8.5', cy: '15.5', r: '1.5', key: '12hfy1' }],
    ['circle', { cx: '8.5', cy: '8.5', r: '1.5', key: 'cn5opk' }],
    ['rect', { x: '3', y: '3', width: '18', height: '18', rx: '2', key: 'h1oib' }],
  ],
  'square-sigma': [
    ['rect', { x: '3', y: '3', width: '18', height: '18', rx: '2', key: 'h1oib' }],
    [
      'path',
      {
        d: 'M15 9a1 1 0 0 0-.999-1H9.499a.5.5 0 0 0-.416.777l1.774 2.67a1 1 0 0 1 0 1.107l-1.774 2.67a.5.5 0 0 0 .416.776h4.602a.9.9 0 0 0 .9-.9',
        key: '10paw0',
      },
    ],
  ],
  'square-slash': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['line', { x1: '9', x2: '15', y1: '15', y2: '9', key: '1dfufj' }],
  ],
  'square-sparkles': [
    ['path', { d: 'M11 15H7', key: 'qgb73g' }],
    [
      'path',
      {
        d: 'M15.41 2.49a.6.6 0 0 1 1.18 0l.63 3.334a1.2 1.2 0 0 0 .956.955l3.334.631a.6.6 0 0 1 0 1.18l-3.334.63a1.2 1.2 0 0 0-.955.956l-.631 3.334a.6.6 0 0 1-1.18 0l-.63-3.334a1.2 1.2 0 0 0-.956-.955L10.49 8.59a.6.6 0 0 1 0-1.18l3.334-.63a1.2 1.2 0 0 0 .955-.956z',
        key: '17bmr6',
      },
    ],
    ['path', { d: 'M21 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h6', key: 'y09zxi' }],
    ['path', { d: 'M9 13v4', key: '190znx' }],
  ],
  'square-square': [
    ['rect', { x: '3', y: '3', width: '18', height: '18', rx: '2', key: 'h1oib' }],
    ['rect', { x: '8', y: '8', width: '8', height: '8', rx: '1', key: 'z9xiuo' }],
  ],
  'square-stack': [
    ['path', { d: 'M4 10c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h4c1.1 0 2 .9 2 2', key: '4i38lg' }],
    ['path', { d: 'M10 16c-1.1 0-2-.9-2-2v-4c0-1.1.9-2 2-2h4c1.1 0 2 .9 2 2', key: 'mlte4a' }],
    ['rect', { width: '8', height: '8', x: '14', y: '14', rx: '2', key: '1fa9i4' }],
  ],
  'square-star': [
    [
      'path',
      {
        d: 'M11.035 7.69a1 1 0 0 1 1.909.024l.737 1.452a1 1 0 0 0 .737.535l1.634.256a1 1 0 0 1 .588 1.806l-1.172 1.168a1 1 0 0 0-.282.866l.259 1.613a1 1 0 0 1-1.541 1.134l-1.465-.75a1 1 0 0 0-.912 0l-1.465.75a1 1 0 0 1-1.539-1.133l.258-1.613a1 1 0 0 0-.282-.866l-1.156-1.153a1 1 0 0 1 .572-1.822l1.633-.256a1 1 0 0 0 .737-.535z',
        key: '13edca',
      },
    ],
    ['rect', { x: '3', y: '3', width: '18', height: '18', rx: '2', key: 'h1oib' }],
  ],
  'square-stop': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['rect', { x: '9', y: '9', width: '6', height: '6', rx: '1', key: '1ssd4o' }],
  ],
  'square-terminal': [
    ['path', { d: 'm7 11 2-2-2-2', key: '1lz0vl' }],
    ['path', { d: 'M11 13h4', key: '1p7l4v' }],
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', ry: '2', key: '1m3agn' }],
  ],
  'square-text-align-bottom-center': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['path', { d: 'M8 13h8', key: '1s9po7' }],
    ['path', { d: 'M10 17h4', key: 'pvmtpo' }],
  ],
  'square-text-align-bottom-left': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['path', { d: 'M7 13h8', key: '1demxy' }],
    ['path', { d: 'M7 17h3', key: 'cep0ot' }],
  ],
  'square-text-align-bottom-right': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['path', { d: 'M9 13h8', key: '198xsu' }],
    ['path', { d: 'M13 17h4', key: '39g6sv' }],
  ],
  'square-text-align-middle-center': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['path', { d: 'M8 10h8', key: 'c7uz4u' }],
    ['path', { d: 'M10 14h4', key: 'kelpxr' }],
  ],
  'square-text-align-middle-left': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['path', { d: 'M7 10h8', key: 'x26qi9' }],
    ['path', { d: 'M7 14h3', key: 'sr585a' }],
  ],
  'square-text-align-middle-right': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['path', { d: 'M9 10h8', key: '15smj2' }],
    ['path', { d: 'M13 14h4', key: '1nxt24' }],
  ],
  'square-text-align-top-center': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['path', { d: 'M8 7h8', key: 'i86dvs' }],
    ['path', { d: 'M10 11h4', key: '1i0mka' }],
  ],
  'square-text-align-top-left': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['path', { d: 'M7 7h8', key: 'af5zfr' }],
    ['path', { d: 'M7 11h3', key: '106bbn' }],
  ],
  'square-text-align-top-right': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['path', { d: 'M9 7h8', key: 'o0u73d' }],
    ['path', { d: 'M13 11h4', key: '1klcj3' }],
  ],
  'square-text': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['path', { d: 'M7 8h8', key: '1jbsf9' }],
    ['path', { d: 'M7 12h10', key: 'b7w52i' }],
    ['path', { d: 'M7 16h6', key: '1vyc9m' }],
  ],
  'square-user-round': [
    ['path', { d: 'M18 21a6 6 0 0 0-12 0', key: 'kaz2du' }],
    ['circle', { cx: '12', cy: '11', r: '4', key: '1gt34v' }],
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
  ],
  'square-user': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['circle', { cx: '12', cy: '10', r: '3', key: 'ilqhr7' }],
    ['path', { d: 'M7 21v-2a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v2', key: '1m6ac2' }],
  ],
  'square-x': [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', ry: '2', key: '1m3agn' }],
    ['path', { d: 'm15 9-6 6', key: '1uzhvr' }],
    ['path', { d: 'm9 9 6 6', key: 'z0biqf' }],
  ],
  square: [['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }]],
  'squares-exclude': [
    [
      'path',
      { d: 'M16 12v2a2 2 0 0 1-2 2H9a1 1 0 0 0-1 1v3a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V10a2 2 0 0 0-2-2', key: '10mrsq' },
    ],
    [
      'path',
      { d: 'M4 16a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v3a1 1 0 0 1-1 1h-5a2 2 0 0 0-2 2v2', key: '1r1efp' },
    ],
  ],
  'squares-intersect': [
    ['path', { d: 'M10 22a2 2 0 0 1-2-2', key: 'i7yj1i' }],
    ['path', { d: 'M14 2a2 2 0 0 1 2 2', key: '170a0m' }],
    ['path', { d: 'M16 22h-2', key: '18d249' }],
    ['path', { d: 'M2 10V8', key: '7yj4fe' }],
    ['path', { d: 'M2 4a2 2 0 0 1 2-2', key: 'ddgnws' }],
    ['path', { d: 'M20 8a2 2 0 0 1 2 2', key: '1770vt' }],
    ['path', { d: 'M22 14v2', key: 'iot8ja' }],
    ['path', { d: 'M22 20a2 2 0 0 1-2 2', key: 'qj8q6g' }],
    ['path', { d: 'M4 16a2 2 0 0 1-2-2', key: '1dnafg' }],
    ['path', { d: 'M8 10a2 2 0 0 1 2-2h5a1 1 0 0 1 1 1v5a2 2 0 0 1-2 2H9a1 1 0 0 1-1-1z', key: 'ci6f0b' }],
    ['path', { d: 'M8 2h2', key: '1gmkwm' }],
  ],
  'squares-subtract': [
    ['path', { d: 'M10 22a2 2 0 0 1-2-2', key: 'i7yj1i' }],
    ['path', { d: 'M16 22h-2', key: '18d249' }],
    [
      'path',
      {
        d: 'M16 4a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h3a1 1 0 0 0 1-1v-5a2 2 0 0 1 2-2h5a1 1 0 0 0 1-1z',
        key: '1njgbb',
      },
    ],
    ['path', { d: 'M20 8a2 2 0 0 1 2 2', key: '1770vt' }],
    ['path', { d: 'M22 14v2', key: 'iot8ja' }],
    ['path', { d: 'M22 20a2 2 0 0 1-2 2', key: 'qj8q6g' }],
  ],
  'squares-unite': [
    [
      'path',
      {
        d: 'M4 16a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v3a1 1 0 0 0 1 1h3a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H10a2 2 0 0 1-2-2v-3a1 1 0 0 0-1-1z',
        key: '17jnth',
      },
    ],
  ],
  'squircle-dashed': [
    ['path', { d: 'M13.77 3.043a34 34 0 0 0-3.54 0', key: '1oaobr' }],
    ['path', { d: 'M13.771 20.956a33 33 0 0 1-3.541.001', key: '95iq0j' }],
    ['path', { d: 'M20.18 17.74c-.51 1.15-1.29 1.93-2.439 2.44', key: '1u6qty' }],
    ['path', { d: 'M20.18 6.259c-.51-1.148-1.291-1.929-2.44-2.438', key: '1ew6g6' }],
    ['path', { d: 'M20.957 10.23a33 33 0 0 1 0 3.54', key: '1l9npr' }],
    ['path', { d: 'M3.043 10.23a34 34 0 0 0 .001 3.541', key: '1it6jm' }],
    ['path', { d: 'M6.26 20.179c-1.15-.508-1.93-1.29-2.44-2.438', key: '14uchd' }],
    ['path', { d: 'M6.26 3.82c-1.149.51-1.93 1.291-2.44 2.44', key: '8k4agb' }],
  ],
  squircle: [['path', { d: 'M12 3c7.2 0 9 1.8 9 9s-1.8 9-9 9-9-1.8-9-9 1.8-9 9-9', key: 'garfkc' }]],
  squirrel: [
    ['path', { d: 'M15.236 22a3 3 0 0 0-2.2-5', key: '21bitc' }],
    ['path', { d: 'M16 20a3 3 0 0 1 3-3h1a2 2 0 0 0 2-2v-2a4 4 0 0 0-4-4V4', key: 'oh0fg0' }],
    ['path', { d: 'M18 13h.01', key: '9veqaj' }],
    [
      'path',
      {
        d: 'M18 6a4 4 0 0 0-4 4 7 7 0 0 0-7 7c0-5 4-5 4-10.5a4.5 4.5 0 1 0-9 0 2.5 2.5 0 0 0 5 0C7 10 3 11 3 17c0 2.8 2.2 5 5 5h10',
        key: '980v8a',
      },
    ],
  ],
  'stairs-arrow-down-left': [
    [
      'path',
      {
        d: 'M2 21h4a1 1 0 0 0 1-1v-3a1 1 0 0 1 1-1h3a1 1 0 0 0 1-1v-3a1 1 0 0 1 1-1h3a1 1 0 0 0 1-1V7a1 1 0 0 1 1-1h4',
        key: '1ul806',
      },
    ],
    ['path', { d: 'm3 9 6-6', key: '1wz8mq' }],
    ['path', { d: 'M7 9H3V5', key: 'xdb5i9' }],
  ],
  'stairs-arrow-up-right': [
    [
      'path',
      {
        d: 'M2 21h4a1 1 0 0 0 1-1v-3a1 1 0 0 1 1-1h3a1 1 0 0 0 1-1v-3a1 1 0 0 1 1-1h3a1 1 0 0 0 1-1V7a1 1 0 0 1 1-1h4',
        key: '1ul806',
      },
    ],
    ['path', { d: 'M5 3h4v4', key: 'vjtnov' }],
    ['path', { d: 'M9 3 3 9', key: 'ahyygn' }],
  ],
  stamp: [
    ['path', { d: 'M14 13V8.5C14 7 15 7 15 5a3 3 0 0 0-6 0c0 2 1 2 1 3.5V13', key: 'i9gjdv' }],
    [
      'path',
      {
        d: 'M20 15.5a2.5 2.5 0 0 0-2.5-2.5h-11A2.5 2.5 0 0 0 4 15.5V17a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1z',
        key: '1vzg3v',
      },
    ],
    ['path', { d: 'M5 22h14', key: 'ehvnwv' }],
  ],
  'star-check': [
    [
      'path',
      {
        d: 'm19.06 12.501 2.78-2.707a.53.53 0 0 0-.294-.905l-5.166-.755a2.1 2.1 0 0 1-1.595-1.16l-2.31-4.68a.53.53 0 0 0-.95.001L9.216 6.974a2.1 2.1 0 0 1-1.597 1.16l-5.165.755a.53.53 0 0 0-.294.906l3.736 3.637a2.1 2.1 0 0 1 .611 1.879l-.88 5.139a.53.53 0 0 0 .769.56l4.617-2.428.027-.014',
        key: '14g7km',
      },
    ],
    ['path', { d: 'm15 18 2 2 4-4', key: '1szwhi' }],
  ],
  'star-half': [
    [
      'path',
      {
        d: 'M12 18.338a2.1 2.1 0 0 0-.987.244L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.12 2.12 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.12 2.12 0 0 0 1.597-1.16l2.309-4.679A.53.53 0 0 1 12 2',
        key: '2ksp49',
      },
    ],
  ],
  'star-minus': [
    ['path', { d: 'M15 18h6', key: '3b3c90' }],
    [
      'path',
      {
        d: 'M17.688 14a2.1 2.1 0 0 1 .416-.568l3.736-3.638a.53.53 0 0 0-.294-.905l-5.166-.755a2.1 2.1 0 0 1-1.595-1.16l-2.31-4.68a.53.53 0 0 0-.95.001L9.216 6.974a2.1 2.1 0 0 1-1.597 1.16l-5.165.755a.53.53 0 0 0-.294.906l3.736 3.637a2.1 2.1 0 0 1 .611 1.879l-.88 5.139a.53.53 0 0 0 .769.56l4.617-2.428.027-.014',
        key: 'rwo527',
      },
    ],
  ],
  'star-off': [
    [
      'path',
      {
        d: 'm10.344 4.688 1.181-2.393a.53.53 0 0 1 .95 0l2.31 4.679a2.12 2.12 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.237 3.152',
        key: '19ctli',
      },
    ],
    [
      'path',
      {
        d: 'm17.945 17.945.43 2.505a.53.53 0 0 1-.771.56l-4.618-2.428a2.12 2.12 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.12 2.12 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a8 8 0 0 0 .4-.099',
        key: 'ptqqvy',
      },
    ],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
  ],
  'star-plus': [
    [
      'path',
      {
        d: 'M11.013 18.582 6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.12 2.12 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.12 2.12 0 0 0 1.597-1.16l2.309-4.679a.53.53 0 0 1 .95 0l2.31 4.679a2.12 2.12 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904L20 11.5',
        key: '1hs8rk',
      },
    ],
    ['path', { d: 'M15 18h6', key: '3b3c90' }],
    ['path', { d: 'M18 15v6', key: '9wciyi' }],
  ],
  'star-x': [
    ['path', { d: 'm15.5 15.5 5 5', key: '1ky94l' }],
    [
      'path',
      {
        d: 'm20.063 11.525 1.777-1.731a.53.53 0 0 0-.294-.905l-5.166-.755a2.1 2.1 0 0 1-1.595-1.16l-2.31-4.68a.53.53 0 0 0-.95.001L9.216 6.974a2.1 2.1 0 0 1-1.597 1.16l-5.165.755a.53.53 0 0 0-.294.906l3.736 3.637a2.1 2.1 0 0 1 .611 1.879l-.88 5.139a.53.53 0 0 0 .769.56l4.617-2.428a2.1 2.1 0 0 1 .987-.243 2 2 0 0 1 .132.004',
        key: '6uuto3',
      },
    ],
    ['path', { d: 'm20.5 15.5-5 5', key: '1w5am3' }],
  ],
  star: [
    [
      'path',
      {
        d: 'M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.12 2.12 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.12 2.12 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.12 2.12 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.12 2.12 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.12 2.12 0 0 0 1.597-1.16z',
        key: '1ijqcx',
      },
    ],
  ],
  'steering-wheel': [
    ['path', { d: 'M10.07 11.483 2.341 9.412', key: 'ch6i5g' }],
    ['path', { d: 'M12 22v-8', key: '1dgrn3' }],
    ['path', { d: 'm13.933 11.483 7.728-2.071', key: '1pintw' }],
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
    ['circle', { cx: '12', cy: '12', r: '2', key: '1c9p78' }],
  ],
  'step-back': [
    [
      'path',
      { d: 'M13.971 4.285A2 2 0 0 1 17 6v12a2 2 0 0 1-3.029 1.715l-9.997-5.998a2 2 0 0 1-.003-3.432z', key: '19qhus' },
    ],
    ['path', { d: 'M21 20V4', key: 'cb8qj8' }],
  ],
  'step-forward': [
    [
      'path',
      { d: 'M10.029 4.285A2 2 0 0 0 7 6v12a2 2 0 0 0 3.029 1.715l9.997-5.998a2 2 0 0 0 .003-3.432z', key: '1ystz2' },
    ],
    ['path', { d: 'M3 4v16', key: '1ph11n' }],
  ],
  stethoscope: [
    ['path', { d: 'M11 2v2', key: '1539x4' }],
    ['path', { d: 'M5 2v2', key: '1yf1q8' }],
    ['path', { d: 'M5 3H4a2 2 0 0 0-2 2v4a6 6 0 0 0 12 0V5a2 2 0 0 0-2-2h-1', key: 'rb5t3r' }],
    ['path', { d: 'M8 15a6 6 0 0 0 12 0v-3', key: 'x18d4x' }],
    ['circle', { cx: '20', cy: '10', r: '2', key: 'ts1r5v' }],
  ],
  sticker: [
    [
      'path',
      {
        d: 'M21 9a2.4 2.4 0 0 0-.706-1.706l-3.588-3.588A2.4 2.4 0 0 0 15 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2z',
        key: '1dfntj',
      },
    ],
    ['path', { d: 'M15 3v5a1 1 0 0 0 1 1h5', key: '6s6qgf' }],
    ['path', { d: 'M8 13h.01', key: '1sbv64' }],
    ['path', { d: 'M16 13h.01', key: 'wip0gl' }],
    ['path', { d: 'M10 16s.8 1 2 1c1.3 0 2-1 2-1', key: '1vvgv3' }],
  ],
  'sticky-note-check': [
    ['path', { d: 'm15 19 2 2 4-4', key: '1wqv71' }],
    ['path', { d: 'M15 3v5a1 1 0 0 0 1 1h5', key: '6s6qgf' }],
    [
      'path',
      {
        d: 'M21 13V9a2.4 2.4 0 0 0-.706-1.706l-3.588-3.588A2.4 2.4 0 0 0 15 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h6.5',
        key: '1onoss',
      },
    ],
  ],
  'sticky-note-minus': [
    ['path', { d: 'M15 3v5a1 1 0 0 0 1 1h5', key: '6s6qgf' }],
    [
      'path',
      {
        d: 'M21 14V9a2.4 2.4 0 0 0-.706-1.706l-3.588-3.588A2.4 2.4 0 0 0 15 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h7.35',
        key: 'g18rj4',
      },
    ],
    ['path', { d: 'M21 18h-6', key: '139f0c' }],
  ],
  'sticky-note-off': [
    ['path', { d: 'M15 3v5a1 1 0 0 0 1 1h5', key: '6s6qgf' }],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
    ['path', { d: 'M3.586 3.586A2 2 0 0 0 3 5v14a2 2 0 0 0 2 2h14a2 2 0 0 0 1.414-.586', key: '12nghy' }],
    ['path', { d: 'M8.656 3H15a2.4 2.4 0 0 1 1.706.706l3.588 3.588A2.4 2.4 0 0 1 21 9v6.344', key: '134c6x' }],
  ],
  'sticky-note-plus': [
    ['path', { d: 'M15 3v5a1 1 0 0 0 1 1h5', key: '6s6qgf' }],
    ['path', { d: 'M18 15v6', key: '9wciyi' }],
    [
      'path',
      {
        d: 'M21 12.356V9a2.4 2.4 0 0 0-.706-1.706l-3.588-3.588A2.4 2.4 0 0 0 15 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h7.355',
        key: '12ish9',
      },
    ],
    ['path', { d: 'M21 18h-6', key: '139f0c' }],
  ],
  'sticky-note-x': [
    ['path', { d: 'M15 3v5a1 1 0 0 0 1 1h5', key: '6s6qgf' }],
    ['path', { d: 'm16 16 5 5', key: '8tpb07' }],
    [
      'path',
      {
        d: 'M21 12V9a2.4 2.4 0 0 0-.706-1.706l-3.588-3.588A2.4 2.4 0 0 0 15 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h7',
        key: '156tez',
      },
    ],
    ['path', { d: 'm21 16-5 5', key: 'kplof2' }],
  ],
  'sticky-note': [
    [
      'path',
      {
        d: 'M21 9a2.4 2.4 0 0 0-.706-1.706l-3.588-3.588A2.4 2.4 0 0 0 15 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2z',
        key: '1dfntj',
      },
    ],
    ['path', { d: 'M15 3v5a1 1 0 0 0 1 1h5', key: '6s6qgf' }],
  ],
  'sticky-notes': [
    [
      'path',
      {
        d: 'M10 8a2.4 2.4 0 0 1 1.706.706l3.588 3.588A2.4 2.4 0 0 1 16 14v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2z',
        key: '19nc0g',
      },
    ],
    ['path', { d: 'M10 8v5a1 1 0 0 0 1 1h5', key: 'm3law1' }],
    [
      'path',
      {
        d: 'M8 4a2 2 0 0 1 2-2h6a2.4 2.4 0 0 1 1.706.706l3.588 3.588A2.4 2.4 0 0 1 22 8v6a2 2 0 0 1-2 2',
        key: '1iu1qd',
      },
    ],
    ['path', { d: 'M16 2v5a1 1 0 0 0 1 1h5', key: 'af171p' }],
  ],
  stone: [
    [
      'path',
      {
        d: 'M11.264 2.205A4 4 0 0 0 6.42 4.211l-4 8a4 4 0 0 0 1.359 5.117l6 4a4 4 0 0 0 4.438 0l6-4a4 4 0 0 0 1.576-4.592l-2-6a4 4 0 0 0-2.53-2.53z',
        key: '1si4ox',
      },
    ],
    ['path', { d: 'M11.99 22 14 12l7.822 3.184', key: '1u8to0' }],
    ['path', { d: 'M14 12 8.47 2.302', key: 'guo3d5' }],
  ],
  store: [
    ['path', { d: 'M15 21v-5a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v5', key: 'slp6dd' }],
    [
      'path',
      {
        d: 'M17.774 10.31a1.12 1.12 0 0 0-1.549 0 2.5 2.5 0 0 1-3.451 0 1.12 1.12 0 0 0-1.548 0 2.5 2.5 0 0 1-3.452 0 1.12 1.12 0 0 0-1.549 0 2.5 2.5 0 0 1-3.77-3.248l2.889-4.184A2 2 0 0 1 7 2h10a2 2 0 0 1 1.653.873l2.895 4.192a2.5 2.5 0 0 1-3.774 3.244',
        key: 'o0xfot',
      },
    ],
    ['path', { d: 'M4 10.95V19a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8.05', key: 'wn3emo' }],
  ],
  'stretch-horizontal': [
    ['rect', { width: '20', height: '6', x: '2', y: '4', rx: '2', key: 'qdearl' }],
    ['rect', { width: '20', height: '6', x: '2', y: '14', rx: '2', key: '1xrn6j' }],
  ],
  'stretch-vertical': [
    ['rect', { width: '6', height: '20', x: '4', y: '2', rx: '2', key: '19qu7m' }],
    ['rect', { width: '6', height: '20', x: '14', y: '2', rx: '2', key: '24v0nk' }],
  ],
  strikethrough: [
    ['path', { d: 'M16 4H9a3 3 0 0 0-2.83 4', key: '43sutm' }],
    ['path', { d: 'M14 12a4 4 0 0 1 0 8H6', key: 'nlfj13' }],
    ['line', { x1: '4', x2: '20', y1: '12', y2: '12', key: '1e0a9i' }],
  ],
  'stroke-line-cap-butt': [
    ['path', { d: 'M14 12h2', key: '5yx4ln' }],
    ['path', { d: 'M2 12h2', key: '1t8f8n' }],
    ['path', { d: 'M2 4h18a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H2', key: '1aykcf' }],
    ['path', { d: 'M20 12h2', key: '1q8mjw' }],
    ['path', { d: 'M8 12h2', key: 'f27al2' }],
  ],
  'stroke-line-cap-round': [
    ['path', { d: 'M13.99 12H14', key: '1r652t' }],
    ['path', { d: 'M2 12h2', key: '1t8f8n' }],
    ['path', { d: 'M2 4h12a8 8 0 0 1 0 16H2', key: '2tc9vr' }],
    ['path', { d: 'M8 12h2', key: 'f27al2' }],
  ],
  'stroke-line-cap-square': [
    ['path', { d: 'M13.99 12H14', key: '1r652t' }],
    ['path', { d: 'M2 12h2', key: '1t8f8n' }],
    ['path', { d: 'M2 4h18a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H2', key: '1aykcf' }],
    ['path', { d: 'M8 12h2', key: 'f27al2' }],
  ],
  'stroke-line-join-bevel': [
    ['path', { d: 'M11 21v-2.002', key: 'j86rnl' }],
    ['path', { d: 'M3 3h8.002a2.4 2.4 0 0 1 1.704.706l7.588 7.588A2.4 2.4 0 0 1 21 12.998V21', key: 'vvtbfr' }],
    ['path', { d: 'M5 13H3', key: '1q8vyj' }],
    ['path', { d: 'M9 13h1a1 1 0 0 1 1 1v1', key: '1tax1m' }],
  ],
  'stroke-line-join-miter': [
    ['path', { d: 'M11 21v-2.002', key: 'j86rnl' }],
    ['path', { d: 'M3 3h16a2 2 0 0 1 2 2v16', key: 'd9mny1' }],
    ['path', { d: 'M5 13H3', key: '1q8vyj' }],
    ['path', { d: 'M9 13h1a1 1 0 0 1 1 1v1', key: '1tax1m' }],
  ],
  'stroke-line-join-round': [
    ['path', { d: 'M11 21v-2.002', key: 'j86rnl' }],
    ['path', { d: 'M3 3h8a10 10 0 0 1 10 10v8', key: 'coy5w9' }],
    ['path', { d: 'M5 13H3', key: '1q8vyj' }],
    ['path', { d: 'M9 13h1a1 1 0 0 1 1 1v1', key: '1tax1m' }],
  ],
  'stroke-width': [
    ['path', { d: 'M3.25 3h17.5', key: 'r8pwzv' }],
    ['rect', { x: '3', y: '7', width: '18', height: '4', rx: '1', key: '1hberx' }],
    ['rect', { x: '3', y: '15', width: '18', height: '6', rx: '1', key: '1epx01' }],
  ],
  subscript: [
    ['path', { d: 'm4 5 8 8', key: '1eunvl' }],
    ['path', { d: 'm12 5-8 8', key: '1ah0jp' }],
    [
      'path',
      {
        d: 'M20 19h-4c0-1.5.44-2 1.5-2.5S20 15.33 20 14c0-.47-.17-.93-.48-1.29a2.11 2.11 0 0 0-2.62-.44c-.42.24-.74.62-.9 1.07',
        key: 'e8ta8j',
      },
    ],
  ],
  summary: [
    ['path', { d: 'M15 4H7', key: 'oyc4c8' }],
    ['path', { d: 'm18 16 3 3-3 3', key: '1d4glt' }],
    ['path', { d: 'M3 4v13a2 2 0 0 0 2 2h16', key: 'o3n0ii' }],
    ['path', { d: 'M7 14h7', key: '16kgpy' }],
    ['path', { d: 'M7 9h12', key: 'ihq7ma' }],
  ],
  'sun-dim': [
    ['circle', { cx: '12', cy: '12', r: '4', key: '4exip2' }],
    ['path', { d: 'M12 4h.01', key: '1ujb9j' }],
    ['path', { d: 'M20 12h.01', key: '1ykeid' }],
    ['path', { d: 'M12 20h.01', key: 'zekei9' }],
    ['path', { d: 'M4 12h.01', key: '158zrr' }],
    ['path', { d: 'M17.657 6.343h.01', key: '31pqzk' }],
    ['path', { d: 'M17.657 17.657h.01', key: 'jehnf4' }],
    ['path', { d: 'M6.343 17.657h.01', key: 'gdk6ow' }],
    ['path', { d: 'M6.343 6.343h.01', key: '1uurf0' }],
  ],
  'sun-medium': [
    ['circle', { cx: '12', cy: '12', r: '4', key: '4exip2' }],
    ['path', { d: 'M12 3v1', key: '1asbbs' }],
    ['path', { d: 'M12 20v1', key: '1wcdkc' }],
    ['path', { d: 'M3 12h1', key: 'lp3yf2' }],
    ['path', { d: 'M20 12h1', key: '1vloll' }],
    ['path', { d: 'm18.364 5.636-.707.707', key: '1hakh0' }],
    ['path', { d: 'm6.343 17.657-.707.707', key: '18m9nf' }],
    ['path', { d: 'm5.636 5.636.707.707', key: '1xv1c5' }],
    ['path', { d: 'm17.657 17.657.707.707', key: 'vl76zb' }],
  ],
  'sun-moon': [
    ['path', { d: 'M12 2v2', key: 'tus03m' }],
    [
      'path',
      {
        d: 'M14.837 16.385a6 6 0 1 1-7.223-7.222c.624-.147.97.66.715 1.248a4 4 0 0 0 5.26 5.259c.589-.255 1.396.09 1.248.715',
        key: 'xlf6rm',
      },
    ],
    ['path', { d: 'M16 12a4 4 0 0 0-4-4', key: '6vsxu' }],
    ['path', { d: 'm19 5-1.256 1.256', key: '1yg6a6' }],
    ['path', { d: 'M20 12h2', key: '1q8mjw' }],
  ],
  'sun-snow': [
    ['path', { d: 'M10 21v-1', key: '1u8rkd' }],
    ['path', { d: 'M10 4V3', key: 'pkzwkn' }],
    ['path', { d: 'M10 9a3 3 0 0 0 0 6', key: 'gv75dk' }],
    ['path', { d: 'm14 20 1.25-2.5L18 18', key: '1chtki' }],
    ['path', { d: 'm14 4 1.25 2.5L18 6', key: '1b4wsy' }],
    ['path', { d: 'm17 21-3-6 1.5-3H22', key: 'o5qa3v' }],
    ['path', { d: 'm17 3-3 6 1.5 3', key: '11697g' }],
    ['path', { d: 'M2 12h1', key: '1uaihz' }],
    ['path', { d: 'm20 10-1.5 2 1.5 2', key: '1swlpi' }],
    ['path', { d: 'm3.64 18.36.7-.7', key: '105rm9' }],
    ['path', { d: 'm4.34 6.34-.7-.7', key: 'd3unjp' }],
  ],
  sun: [
    ['circle', { cx: '12', cy: '12', r: '4', key: '4exip2' }],
    ['path', { d: 'M12 2v2', key: 'tus03m' }],
    ['path', { d: 'M12 20v2', key: '1lh1kg' }],
    ['path', { d: 'm4.93 4.93 1.41 1.41', key: '149t6j' }],
    ['path', { d: 'm17.66 17.66 1.41 1.41', key: 'ptbguv' }],
    ['path', { d: 'M2 12h2', key: '1t8f8n' }],
    ['path', { d: 'M20 12h2', key: '1q8mjw' }],
    ['path', { d: 'm6.34 17.66-1.41 1.41', key: '1m8zz5' }],
    ['path', { d: 'm19.07 4.93-1.41 1.41', key: '1shlcs' }],
  ],
  sunrise: [
    ['path', { d: 'M12 3v6', key: '1holv5' }],
    ['path', { d: 'M16 17a4 4 0 0 0-8 0', key: '180win' }],
    ['path', { d: 'm19.07 9.93-1.41 1.41', key: '1vdfeg' }],
    ['path', { d: 'M2 17h2', key: '7oei6x' }],
    ['path', { d: 'M20 17h2', key: '1fpfkl' }],
    ['path', { d: 'M22 21H2', key: '1gy6en' }],
    ['path', { d: 'm4.93 9.93 1.41 1.41', key: '1vwisp' }],
    ['path', { d: 'm9 6 3-3 3 3', key: '1t5rr5' }],
  ],
  sunset: [
    ['path', { d: 'M12 9V3', key: 'da5inc' }],
    ['path', { d: 'm15 6-3 3-3-3', key: 'u8yd54' }],
    ['path', { d: 'M16 17a4 4 0 0 0-8 0', key: '180win' }],
    ['path', { d: 'm19.07 9.93-1.41 1.41', key: '1vdfeg' }],
    ['path', { d: 'M2 17h2', key: '7oei6x' }],
    ['path', { d: 'M20 17h2', key: '1fpfkl' }],
    ['path', { d: 'M22 21H2', key: '1gy6en' }],
    ['path', { d: 'm4.93 9.93 1.41 1.41', key: '1vwisp' }],
  ],
  superscript: [
    ['path', { d: 'm4 19 8-8', key: 'hr47gm' }],
    ['path', { d: 'm12 19-8-8', key: '1dhhmo' }],
    [
      'path',
      {
        d: 'M20 12h-4c0-1.5.442-2 1.5-2.5S20 8.334 20 7.002c0-.472-.17-.93-.484-1.29a2.105 2.105 0 0 0-2.617-.436c-.42.239-.738.614-.899 1.06',
        key: '1dfcux',
      },
    ],
  ],
  'swatch-book': [
    ['path', { d: 'M11 17a4 4 0 0 1-8 0V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2Z', key: '1ldrpk' }],
    ['path', { d: 'M16.7 13H19a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H7', key: '11i5po' }],
    ['path', { d: 'M7 17h.01', key: '19xn7k' }],
    ['path', { d: 'm11 8 2.3-2.3a2.4 2.4 0 0 1 3.404.004L18.6 7.6a2.4 2.4 0 0 1 .026 3.434L9.9 19.8', key: 'o2gii7' }],
  ],
  'swiss-franc': [
    ['path', { d: 'M10 10h7', key: 'jlzm20' }],
    ['path', { d: 'M10 20V5a1 1 0 0 1 1-1h7', key: '1wbvn8' }],
    ['path', { d: 'M6 16h9', key: '2py0wn' }],
  ],
  'switch-camera': [
    ['path', { d: 'M11 19H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h5', key: 'mtk2lu' }],
    ['path', { d: 'M13 5h7a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-5', key: '120jsl' }],
    ['circle', { cx: '12', cy: '12', r: '3', key: '1v7zrd' }],
    ['path', { d: 'm18 22-3-3 3-3', key: 'kgdoj7' }],
    ['path', { d: 'm6 2 3 3-3 3', key: '1fnbkv' }],
  ],
  sword: [
    ['path', { d: 'm11 19-6-6', key: 's7kpr' }],
    ['path', { d: 'm5 21-2-2', key: '1kw20b' }],
    ['path', { d: 'm8 16-4 4', key: '1oqv8h' }],
    ['path', { d: 'M9.5 17.5 20.414 6.586A2 2 0 0 0 21 5.172V3h-2.172a2 2 0 0 0-1.414.586L6.5 14.5', key: '117rjm' }],
  ],
  swords: [
    ['path', { d: 'm13 19 6-6', key: 'gj6q8g' }],
    ['path', { d: 'M14.5 17.5 3.586 6.586A2 2 0 0 1 3 5.172V3h2.172a2 2 0 0 1 1.414.586L17.5 14.5', key: '1nvnmn' }],
    [
      'path',
      { d: 'm14.828 6.172 2.586-2.586A2 2 0 0 1 18.828 3H21v2.172a2 2 0 0 1-.586 1.414l-2.586 2.586', key: 'q1ruqz' },
    ],
    ['path', { d: 'm16 16 4 4', key: 'up5ibb' }],
    ['path', { d: 'm19 21 2-2', key: '1phfkn' }],
    ['path', { d: 'm5 14 4 4', key: '1gk0qx' }],
    ['path', { d: 'm5 21-2-2', key: '1kw20b' }],
    ['path', { d: 'M7.5 16.5 4 20', key: '14nozp' }],
  ],
  syringe: [
    ['path', { d: 'm18 2 4 4', key: '22kx64' }],
    ['path', { d: 'm17 7 3-3', key: '1w1zoj' }],
    ['path', { d: 'M19 9 8.7 19.3c-1 1-2.5 1-3.4 0l-.6-.6c-1-1-1-2.5 0-3.4L15 5', key: '1exhtz' }],
    ['path', { d: 'm9 11 4 4', key: 'rovt3i' }],
    ['path', { d: 'm5 19-3 3', key: '59f2uf' }],
    ['path', { d: 'm14 4 6 6', key: 'yqp9t2' }],
  ],
  'table-2': [
    ['path', { d: 'M3 9h18', key: '1pudct' }],
    ['path', { d: 'M9 3v18', key: 'fh3hqa' }],
    ['rect', { x: '3', y: '3', width: '18', height: '18', rx: '2', key: 'h1oib' }],
  ],
  'table-cells-merge': [
    ['path', { d: 'M12 21v-6', key: 'lihzve' }],
    ['path', { d: 'M12 9V3', key: 'da5inc' }],
    ['path', { d: 'M3 15h18', key: '5xshup' }],
    ['path', { d: 'M3 9h18', key: '1pudct' }],
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
  ],
  'table-cells-split': [
    ['path', { d: 'M12 15V9', key: '8c7uyn' }],
    ['path', { d: 'M3 15h18', key: '5xshup' }],
    ['path', { d: 'M3 9h18', key: '1pudct' }],
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
  ],
  'table-columns-split': [
    ['path', { d: 'M14 14v2', key: 'w2a1xv' }],
    ['path', { d: 'M14 20v2', key: '1lq872' }],
    ['path', { d: 'M14 2v2', key: '6buw04' }],
    ['path', { d: 'M14 8v2', key: 'i67w9a' }],
    ['path', { d: 'M2 15h8', key: '82wtch' }],
    ['path', { d: 'M2 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H2', key: 'up0l64' }],
    ['path', { d: 'M2 9h8', key: 'yelfik' }],
    ['path', { d: 'M22 15h-4', key: '1es58f' }],
    ['path', { d: 'M22 3h-2a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h2', key: 'pdjoqf' }],
    ['path', { d: 'M22 9h-4', key: '1luja7' }],
    ['path', { d: 'M5 3v18', key: '14hmio' }],
  ],
  'table-of-contents': [
    ['path', { d: 'M16 5H3', key: 'm91uny' }],
    ['path', { d: 'M16 12H3', key: '1a2rj7' }],
    ['path', { d: 'M16 19H3', key: 'zzsher' }],
    ['path', { d: 'M21 5h.01', key: 'wa75ra' }],
    ['path', { d: 'M21 12h.01', key: 'msek7k' }],
    ['path', { d: 'M21 19h.01', key: 'qvbq2j' }],
  ],
  'table-properties': [
    ['path', { d: 'M15 3v18', key: '14nvp0' }],
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['path', { d: 'M21 9H3', key: '1338ky' }],
    ['path', { d: 'M21 15H3', key: '9uk58r' }],
  ],
  'table-rows-split': [
    ['path', { d: 'M14 10h2', key: '1lstlu' }],
    ['path', { d: 'M15 22v-8', key: '1fwwgm' }],
    ['path', { d: 'M15 2v4', key: '1044rn' }],
    ['path', { d: 'M2 10h2', key: '1r8dkt' }],
    ['path', { d: 'M20 10h2', key: '1ug425' }],
    ['path', { d: 'M3 19h18', key: 'awlh7x' }],
    ['path', { d: 'M3 22v-6a2 2 135 0 1 2-2h14a2 2 45 0 1 2 2v6', key: 'ibqhof' }],
    ['path', { d: 'M3 2v2a2 2 45 0 0 2 2h14a2 2 135 0 0 2-2V2', key: '1uenja' }],
    ['path', { d: 'M8 10h2', key: '66od0' }],
    ['path', { d: 'M9 22v-8', key: 'fmnu31' }],
    ['path', { d: 'M9 2v4', key: 'j1yeou' }],
  ],
  'table-tennis': [
    [
      'path',
      {
        d: 'M20.925 15.271A9 9 0 0 0 6.636 4.636L4.775 6.497a6 6 0 0 0 0 8.486l.267.267a.5.5 0 0 1 0 .707l-2.416 2.416a1 1 0 1 0 3.001 3l2.42-2.422a.5.5 0 0 1 .708 0l.267.267a6 6 0 0 0 6.03 1.487',
        key: 'uu3dko',
      },
    ],
    ['path', { d: 'M3.79 7.79 14 18', key: '3a65dr' }],
    ['circle', { cx: '18', cy: '18', r: '4', key: 'lned0m' }],
  ],
  table: [
    ['path', { d: 'M12 3v18', key: '108xh3' }],
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['path', { d: 'M3 9h18', key: '1pudct' }],
    ['path', { d: 'M3 15h18', key: '5xshup' }],
  ],
  'tablet-smartphone': [
    ['path', { d: 'M5 4a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2h-4.4', key: 'rurjw7' }],
    ['path', { d: 'M7 18h.01', key: '1kxoes' }],
    ['rect', { x: '3', y: '8', width: '8', height: '14', rx: '2', key: 'y0kldx' }],
  ],
  tablet: [
    ['rect', { width: '16', height: '20', x: '4', y: '2', rx: '2', ry: '2', key: '76otgf' }],
    ['line', { x1: '12', x2: '12.01', y1: '18', y2: '18', key: '1dp563' }],
  ],
  tablets: [
    ['circle', { cx: '7', cy: '7', r: '5', key: 'x29byf' }],
    ['circle', { cx: '17', cy: '17', r: '5', key: '1op1d2' }],
    ['path', { d: 'M12 17h10', key: 'ls21zv' }],
    ['path', { d: 'm3.46 10.54 7.08-7.08', key: '1rehiu' }],
  ],
  'tag-plus': [
    ['path', { d: 'M16 13h6', key: '1um0mj' }],
    [
      'path',
      {
        d: 'm16.5 6.5-3.914-3.914A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l1.79-1.79',
        key: 'dp0yc9',
      },
    ],
    ['path', { d: 'M19 10v6', key: '13mz7b' }],
    ['circle', { cx: '7.5', cy: '7.5', r: '.5', fill: 'currentColor', key: 'kqv944' }],
  ],
  'tag-x': [
    [
      'path',
      {
        d: 'm16.5 6.5-3.914-3.914A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.43 2.43 0 0 0 3.42 0l1.79-1.79',
        key: 'hu94c9',
      },
    ],
    ['path', { d: 'm16.5 10.5 5 5', key: '1jo8bf' }],
    ['path', { d: 'm21.5 10.5-5 5', key: 'jzei60' }],
    ['circle', { cx: '7.5', cy: '7.5', r: '.5', fill: 'currentColor', key: 'kqv944' }],
  ],
  tag: [
    [
      'path',
      {
        d: 'M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z',
        key: 'vktsd0',
      },
    ],
    ['circle', { cx: '7.5', cy: '7.5', r: '.5', fill: 'currentColor', key: 'kqv944' }],
  ],
  tags: [
    [
      'path',
      {
        d: 'M13.172 2a2 2 0 0 1 1.414.586l6.71 6.71a2.4 2.4 0 0 1 0 3.408l-4.592 4.592a2.4 2.4 0 0 1-3.408 0l-6.71-6.71A2 2 0 0 1 6 9.172V3a1 1 0 0 1 1-1z',
        key: '16rjxf',
      },
    ],
    ['path', { d: 'M2 7v6.172a2 2 0 0 0 .586 1.414l6.71 6.71a2.4 2.4 0 0 0 3.191.193', key: '178nd4' }],
    ['circle', { cx: '10.5', cy: '6.5', r: '.5', fill: 'currentColor', key: '12ikhr' }],
  ],
  'tally-1': [['path', { d: 'M4 4v16', key: '6qkkli' }]],
  'tally-2': [
    ['path', { d: 'M4 4v16', key: '6qkkli' }],
    ['path', { d: 'M9 4v16', key: '81ygyz' }],
  ],
  'tally-3': [
    ['path', { d: 'M4 4v16', key: '6qkkli' }],
    ['path', { d: 'M9 4v16', key: '81ygyz' }],
    ['path', { d: 'M14 4v16', key: '12vmem' }],
  ],
  'tally-4': [
    ['path', { d: 'M4 4v16', key: '6qkkli' }],
    ['path', { d: 'M9 4v16', key: '81ygyz' }],
    ['path', { d: 'M14 4v16', key: '12vmem' }],
    ['path', { d: 'M19 4v16', key: '8ij5ei' }],
  ],
  'tally-5': [
    ['path', { d: 'M4 4v16', key: '6qkkli' }],
    ['path', { d: 'M9 4v16', key: '81ygyz' }],
    ['path', { d: 'M14 4v16', key: '12vmem' }],
    ['path', { d: 'M19 4v16', key: '8ij5ei' }],
    ['path', { d: 'M22 6 2 18', key: 'h9moai' }],
  ],
  tangent: [
    ['circle', { cx: '17', cy: '4', r: '2', key: 'y5j2s2' }],
    ['path', { d: 'M15.59 5.41 5.41 15.59', key: 'l0vprr' }],
    ['circle', { cx: '4', cy: '17', r: '2', key: '9p4efm' }],
    ['path', { d: 'M12 22s-4-9-1.5-11.5S22 12 22 12', key: '1twk4o' }],
  ],
  target: [
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
    ['circle', { cx: '12', cy: '12', r: '6', key: '1vlfrh' }],
    ['circle', { cx: '12', cy: '12', r: '2', key: '1c9p78' }],
  ],
  telescope: [
    [
      'path',
      {
        d: 'm10.065 12.493-6.18 1.318a.934.934 0 0 1-1.108-.702l-.537-2.15a1.07 1.07 0 0 1 .691-1.265l13.504-4.44',
        key: 'k4qptu',
      },
    ],
    ['path', { d: 'm13.56 11.747 4.332-.924', key: '19l80z' }],
    ['path', { d: 'm16 21-3.105-6.21', key: '7oh9d' }],
    [
      'path',
      {
        d: 'M16.485 5.94a2 2 0 0 1 1.455-2.425l1.09-.272a1 1 0 0 1 1.212.727l1.515 6.06a1 1 0 0 1-.727 1.213l-1.09.272a2 2 0 0 1-2.425-1.455z',
        key: 'm7xp4m',
      },
    ],
    ['path', { d: 'm6.158 8.633 1.114 4.456', key: '74o979' }],
    ['path', { d: 'm8 21 3.105-6.21', key: '1fvxut' }],
    ['circle', { cx: '12', cy: '13', r: '2', key: '1c1ljs' }],
  ],
  'tennis-ball': [
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
    ['path', { d: 'M2 12A10 10 0 0 0 12 2', key: 'pwfdk6' }],
    ['path', { d: 'M22 12a10 10 0 0 0-10 10', key: '1bzzsr' }],
  ],
  'tent-tree': [
    ['circle', { cx: '4', cy: '4', r: '2', key: 'bt5ra8' }],
    ['path', { d: 'm14 5 3-3 3 3', key: '1sorif' }],
    ['path', { d: 'm14 10 3-3 3 3', key: '1jyi9h' }],
    ['path', { d: 'M17 14V2', key: '8ymqnk' }],
    ['path', { d: 'M17 14H7l-5 8h20Z', key: '13ar7p' }],
    ['path', { d: 'M8 14v8', key: '1ghmqk' }],
    ['path', { d: 'm9 14 5 8', key: '13pgi6' }],
  ],
  tent: [
    ['path', { d: 'M3.5 21 14 3', key: '1szst5' }],
    ['path', { d: 'M20.5 21 10 3', key: '1310c3' }],
    ['path', { d: 'M15.5 21 12 15l-3.5 6', key: '1ddtfw' }],
    ['path', { d: 'M2 21h20', key: '1nyx9w' }],
  ],
  terminal: [
    ['path', { d: 'M12 19h8', key: 'baeox8' }],
    ['path', { d: 'm4 17 6-6-6-6', key: '1yngyt' }],
  ],
  'test-tube-diagonal': [
    ['path', { d: 'M21 7 6.82 21.18a2.83 2.83 0 0 1-3.99-.01 2.83 2.83 0 0 1 0-4L17 3', key: '13i5y4' }],
    ['path', { d: 'm16 2 6 6', key: '1gw87d' }],
    ['path', { d: 'M12 16H4', key: '1cjfip' }],
  ],
  'test-tube': [
    ['path', { d: 'M14.5 2v17.5c0 1.4-1.1 2.5-2.5 2.5s-2.5-1.1-2.5-2.5V2', key: '1aupc3' }],
    ['path', { d: 'M8.5 2h7', key: 'csnxdl' }],
    ['path', { d: 'M14.5 16h-5', key: '1ox875' }],
  ],
  'test-tubes': [
    ['path', { d: 'M9 2v17.5A2.5 2.5 0 0 1 6.5 22 2.5 2.5 0 0 1 4 19.5V2', key: '1utee3' }],
    ['path', { d: 'M20 2v17.5a2.5 2.5 0 0 1-2.5 2.5 2.5 2.5 0 0 1-2.5-2.5V2', key: '4u9apw' }],
    ['path', { d: 'M3 2h7', key: '7s29d5' }],
    ['path', { d: 'M14 2h7', key: '7sicin' }],
    ['path', { d: 'M9 16H4', key: '1bfye3' }],
    ['path', { d: 'M20 16h-5', key: 'ddnjpe' }],
  ],
  'text-align-center': [
    ['path', { d: 'M21 5H3', key: '1fi0y6' }],
    ['path', { d: 'M17 12H7', key: '16if0g' }],
    ['path', { d: 'M19 19H5', key: 'vjpgq2' }],
  ],
  'text-align-end': [
    ['path', { d: 'M21 5H3', key: '1fi0y6' }],
    ['path', { d: 'M21 12H9', key: 'dn1m92' }],
    ['path', { d: 'M21 19H7', key: '4cu937' }],
  ],
  'text-align-justify-center': [
    ['path', { d: 'M3 5h18', key: '1u36vt' }],
    ['path', { d: 'M3 12h18', key: '1i2n21' }],
    ['path', { d: 'M7 19h10', key: 'lpd9lt' }],
  ],
  'text-align-justify-end': [
    ['path', { d: 'M3 5h18', key: '1u36vt' }],
    ['path', { d: 'M3 12h18', key: '1i2n21' }],
    ['path', { d: 'M11 19h10', key: '11t30w' }],
  ],
  'text-align-justify-start': [
    ['path', { d: 'M3 5h18', key: '1u36vt' }],
    ['path', { d: 'M3 12h18', key: '1i2n21' }],
    ['path', { d: 'M3 19h10', key: 'ctrkv9' }],
  ],
  'text-align-justify': [
    ['path', { d: 'M3 5h18', key: '1u36vt' }],
    ['path', { d: 'M3 12h18', key: '1i2n21' }],
    ['path', { d: 'M3 19h18', key: 'awlh7x' }],
  ],
  'text-align-start': [
    ['path', { d: 'M21 5H3', key: '1fi0y6' }],
    ['path', { d: 'M15 12H3', key: '6jk70r' }],
    ['path', { d: 'M17 19H3', key: 'z6ezky' }],
  ],
  'text-cursor-input': [
    ['path', { d: 'M12 20h-1a2 2 0 0 1-2-2 2 2 0 0 1-2 2H6', key: '1528k5' }],
    ['path', { d: 'M13 8h7a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-7', key: '13ksps' }],
    ['path', { d: 'M5 16H4a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h1', key: '1n9rhb' }],
    ['path', { d: 'M6 4h1a2 2 0 0 1 2 2 2 2 0 0 1 2-2h1', key: '1mj8rg' }],
    ['path', { d: 'M9 6v12', key: 'velyjx' }],
  ],
  'text-cursor': [
    ['path', { d: 'M17 22h-1a4 4 0 0 1-4-4V6a4 4 0 0 1 4-4h1', key: 'uvaxm9' }],
    ['path', { d: 'M7 22h1a4 4 0 0 0 4-4', key: '1l7xii' }],
    ['path', { d: 'M7 2h1a4 4 0 0 1 4 4', key: '1vrvvh' }],
  ],
  'text-initial': [
    ['path', { d: 'M15 5h6', key: '1pr8yx' }],
    ['path', { d: 'M15 12h6', key: 'upa0zy' }],
    ['path', { d: 'M3 19h18', key: 'awlh7x' }],
    ['path', { d: 'm3 12 3.553-7.724a.5.5 0 0 1 .894 0L11 12', key: '6lvno8' }],
    ['path', { d: 'M3.92 10h6.16', key: '1tl8ex' }],
  ],
  'text-pen': [
    ['path', { d: 'M12 12H3', key: '18klou' }],
    ['path', { d: 'M21 5H3', key: '1fi0y6' }],
    [
      'path',
      {
        d: 'M21.377 14.626a1 1 0 1 0-3.004-3.004l-5.01 5.012a2 2 0 0 0-.506.854l-.837 2.87a.5.5 0 0 0 .62.62l2.87-.837a2 2 0 0 0 .854-.506z',
        key: '1qqsy8',
      },
    ],
    ['path', { d: 'M8 19H3', key: 'utnfng' }],
  ],
  'text-quote': [
    ['path', { d: 'M17 5H3', key: '1cn7zz' }],
    ['path', { d: 'M21 12H8', key: 'scolzb' }],
    ['path', { d: 'M21 19H8', key: '13qgcb' }],
    ['path', { d: 'M3 12v7', key: '1ri8j3' }],
  ],
  'text-search': [
    ['path', { d: 'M21 5H3', key: '1fi0y6' }],
    ['path', { d: 'M10 12H3', key: '1ulcyk' }],
    ['path', { d: 'M10 19H3', key: '108z41' }],
    ['circle', { cx: '17', cy: '15', r: '3', key: '1upz2a' }],
    ['path', { d: 'm21 19-1.9-1.9', key: 'dwi7p8' }],
  ],
  'text-wrap': [
    ['path', { d: 'm16 16-3 3 3 3', key: '117b85' }],
    ['path', { d: 'M3 12h14.5a1 1 0 0 1 0 7H13', key: '18xa6z' }],
    ['path', { d: 'M3 19h6', key: '1ygdsz' }],
    ['path', { d: 'M3 5h18', key: '1u36vt' }],
  ],
  theater: [
    ['path', { d: 'M2 10s3-3 3-8', key: '3xiif0' }],
    ['path', { d: 'M22 10s-3-3-3-8', key: 'ioaa5q' }],
    ['path', { d: 'M10 2c0 4.4-3.6 8-8 8', key: '16fkpi' }],
    ['path', { d: 'M14 2c0 4.4 3.6 8 8 8', key: 'b9eulq' }],
    ['path', { d: 'M2 10s2 2 2 5', key: '1au1lb' }],
    ['path', { d: 'M22 10s-2 2-2 5', key: 'qi2y5e' }],
    ['path', { d: 'M8 15h8', key: '45n4r' }],
    ['path', { d: 'M2 22v-1a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v1', key: '1vsc2m' }],
    ['path', { d: 'M14 22v-1a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v1', key: 'hrha4u' }],
  ],
  'thermometer-snowflake': [
    ['path', { d: 'm10 20-1.25-2.5L6 18', key: '18frcb' }],
    ['path', { d: 'M10 4 8.75 6.5 6 6', key: '7mghy3' }],
    ['path', { d: 'M10.585 15H10', key: '4nqulp' }],
    ['path', { d: 'M2 12h6.5L10 9', key: 'kv9z4n' }],
    ['path', { d: 'M20 14.54a4 4 0 1 1-4 0V4a2 2 0 0 1 4 0z', key: 'yu0u2z' }],
    ['path', { d: 'm4 10 1.5 2L4 14', key: 'k9enpj' }],
    ['path', { d: 'm7 21 3-6-1.5-3', key: 'j8hb9u' }],
    ['path', { d: 'm7 3 3 6h2', key: '1bbqgq' }],
  ],
  'thermometer-sun': [
    ['path', { d: 'M12 2v2', key: 'tus03m' }],
    ['path', { d: 'M12 8a4 4 0 0 0-1.645 7.647', key: 'wz5p04' }],
    ['path', { d: 'M2 12h2', key: '1t8f8n' }],
    ['path', { d: 'M20 14.54a4 4 0 1 1-4 0V4a2 2 0 0 1 4 0z', key: 'yu0u2z' }],
    ['path', { d: 'm4.93 4.93 1.41 1.41', key: '149t6j' }],
    ['path', { d: 'm6.34 17.66-1.41 1.41', key: '1m8zz5' }],
  ],
  thermometer: [['path', { d: 'M14 4v10.54a4 4 0 1 1-4 0V4a2 2 0 0 1 4 0', key: '1qwqy4' }]],
  'thumbs-down': [
    [
      'path',
      {
        d: 'M9 18.12 10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88',
        key: 'nqahsp',
      },
    ],
    ['path', { d: 'M17 14V2', key: '8ymqnk' }],
  ],
  'thumbs-up': [
    [
      'path',
      {
        d: 'M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88',
        key: 'txridt',
      },
    ],
    ['path', { d: 'M7 10v12', key: '1qc93n' }],
  ],
  'tic-tac-toe': [
    ['path', { d: 'M12 2v20', key: 't6zp3m' }],
    ['path', { d: 'm21 16-5 5', key: 'kplof2' }],
    ['path', { d: 'm21 21-5-5', key: 't60xrr' }],
    ['path', { d: 'M22 12H2', key: 'v4uh5a' }],
    ['path', { d: 'M8 3 3 8', key: '3mf1mf' }],
    ['path', { d: 'M8 8 3 3', key: '176qcj' }],
    ['circle', { cx: '18.5', cy: '5.5', r: '2.5', key: '1soi6c' }],
    ['circle', { cx: '5.5', cy: '18.5', r: '2.5', key: 's5276v' }],
  ],
  'ticket-check': [
    [
      'path',
      {
        d: 'M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z',
        key: 'qn84l0',
      },
    ],
    ['path', { d: 'm9 12 2 2 4-4', key: 'dzmm74' }],
  ],
  'ticket-minus': [
    [
      'path',
      {
        d: 'M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z',
        key: 'qn84l0',
      },
    ],
    ['path', { d: 'M9 12h6', key: '1c52cq' }],
  ],
  'ticket-percent': [
    [
      'path',
      {
        d: 'M2 9a3 3 0 1 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 1 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z',
        key: '1l48ns',
      },
    ],
    ['path', { d: 'M9 9h.01', key: '1q5me6' }],
    ['path', { d: 'm15 9-6 6', key: '1uzhvr' }],
    ['path', { d: 'M15 15h.01', key: 'lqbp3k' }],
  ],
  'ticket-plus': [
    [
      'path',
      {
        d: 'M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z',
        key: 'qn84l0',
      },
    ],
    ['path', { d: 'M9 12h6', key: '1c52cq' }],
    ['path', { d: 'M12 9v6', key: '199k2o' }],
  ],
  'ticket-slash': [
    [
      'path',
      {
        d: 'M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z',
        key: 'qn84l0',
      },
    ],
    ['path', { d: 'm9.5 14.5 5-5', key: 'qviqfa' }],
  ],
  'ticket-x': [
    [
      'path',
      {
        d: 'M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z',
        key: 'qn84l0',
      },
    ],
    ['path', { d: 'm9.5 14.5 5-5', key: 'qviqfa' }],
    ['path', { d: 'm9.5 9.5 5 5', key: '18nt4w' }],
  ],
  ticket: [
    [
      'path',
      {
        d: 'M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z',
        key: 'qn84l0',
      },
    ],
    ['path', { d: 'M13 5v2', key: 'dyzc3o' }],
    ['path', { d: 'M13 17v2', key: '1ont0d' }],
    ['path', { d: 'M13 11v2', key: '1wjjxi' }],
  ],
  'tickets-plane': [
    ['path', { d: 'M10.5 17h1.227a2 2 0 0 0 1.345-.52L18 12', key: '16muxl' }],
    ['path', { d: 'm12 13.5 3.794.506', key: '6v5z87' }],
    ['path', { d: 'm3.173 8.18 11-5a2 2 0 0 1 2.647.993L18.56 8', key: '15hfpj' }],
    ['path', { d: 'M6 10V8', key: '1y41hn' }],
    ['path', { d: 'M6 14v1', key: 'cao2tf' }],
    ['path', { d: 'M6 19v2', key: '1loha6' }],
    ['rect', { x: '2', y: '8', width: '20', height: '13', rx: '2', key: 'p3bz5l' }],
  ],
  tickets: [
    ['path', { d: 'm3.173 8.18 11-5a2 2 0 0 1 2.647.993L18.56 8', key: '15hfpj' }],
    ['path', { d: 'M6 10V8', key: '1y41hn' }],
    ['path', { d: 'M6 14v1', key: 'cao2tf' }],
    ['path', { d: 'M6 19v2', key: '1loha6' }],
    ['rect', { x: '2', y: '8', width: '20', height: '13', rx: '2', key: 'p3bz5l' }],
  ],
  timeline: [
    ['path', { d: 'M4 12h.01', key: '158zrr' }],
    ['path', { d: 'M4 16h.01', key: 'jrnfb7' }],
    ['path', { d: 'M4 20h.01', key: 'orx0iu' }],
    ['path', { d: 'M4 4h.01', key: 'cieki8' }],
    ['path', { d: 'M4 8h.01', key: '43g258' }],
    [
      'path',
      {
        d: 'M9.414 13.414a2 2 0 0 0 1.414.586H19a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1h-8.172a2 2 0 0 0-1.414.586L8 12z',
        key: '1pvxkf',
      },
    ],
    [
      'path',
      {
        d: 'M9.414 21.414a2 2 0 0 0 1.414.586H19a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1h-8.172a2 2 0 0 0-1.414.586L8 20z',
        key: '1k13gh',
      },
    ],
    [
      'path',
      {
        d: 'M9.414 5.414A2 2 0 0 0 10.828 6H19a1 1 0 0 0 1-1V3a1 1 0 0 0-1-1h-8.172a2 2 0 0 0-1.414.586L8 4z',
        key: '12x0hd',
      },
    ],
  ],
  'timer-off': [
    ['path', { d: 'M10 2h4', key: 'n1abiw' }],
    ['path', { d: 'M4.6 11a8 8 0 0 0 1.7 8.7 8 8 0 0 0 8.7 1.7', key: '10he05' }],
    ['path', { d: 'M7.4 7.4a8 8 0 0 1 10.3 1 8 8 0 0 1 .9 10.2', key: '15f7sh' }],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
    ['path', { d: 'M12 12v-2', key: 'fwoke6' }],
  ],
  'timer-reset': [
    ['path', { d: 'M10 2h4', key: 'n1abiw' }],
    ['path', { d: 'M12 14v-4', key: '1evpnu' }],
    ['path', { d: 'M4 13a8 8 0 0 1 8-7 8 8 0 1 1-5.3 14L4 17.6', key: '1ts96g' }],
    ['path', { d: 'M9 17H4v5', key: '8t5av' }],
  ],
  timer: [
    ['line', { x1: '10', x2: '14', y1: '2', y2: '2', key: '14vaq8' }],
    ['line', { x1: '12', x2: '15', y1: '14', y2: '11', key: '17fdiu' }],
    ['circle', { cx: '12', cy: '14', r: '8', key: '1e1u0o' }],
  ],
  'toggle-left': [
    ['circle', { cx: '9', cy: '12', r: '3', key: 'u3jwor' }],
    ['rect', { width: '20', height: '14', x: '2', y: '5', rx: '7', key: 'g7kal2' }],
  ],
  'toggle-right': [
    ['circle', { cx: '15', cy: '12', r: '3', key: '1afu0r' }],
    ['rect', { width: '20', height: '14', x: '2', y: '5', rx: '7', key: 'g7kal2' }],
  ],
  toilet: [
    [
      'path',
      {
        d: 'M7 12h13a1 1 0 0 1 1 1 5 5 0 0 1-5 5h-.598a.5.5 0 0 0-.424.765l1.544 2.47a.5.5 0 0 1-.424.765H5.402a.5.5 0 0 1-.424-.765L7 18',
        key: 'kc4kqr',
      },
    ],
    ['path', { d: 'M8 18a5 5 0 0 1-5-5V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v8', key: '1tqs57' }],
  ],
  tombstone: [
    ['path', { d: 'M11 10h2', key: '1d6wy4' }],
    ['path', { d: 'M19 21V10a7 7 0 0 0-14 0v11', key: 'lqxaok' }],
    ['path', { d: 'M2 21h20', key: '1nyx9w' }],
    ['path', { d: 'M9 14h6', key: '159ibu' }],
  ],
  'tool-case': [
    ['path', { d: 'M10 15h4', key: '192ueg' }],
    [
      'path',
      {
        d: 'm14.5 4.058.571-1.429a1 1 0 0 1 1.3-.558l5 2a1 1 0 0 1 .549.534.88.88 0 0 1 .01.765l-2.332 5.83',
        key: 'ie20er',
      },
    ],
    [
      'path',
      {
        d: 'M15.634 11a2 2 0 0 0-.186-.34l-1.17-1.757 1.31-1.656a2 2 0 0 0-2.109-3.165l-2.032.57-1.17-1.758a2 2 0 0 0-3.664 1.028l-.086 2.11-2.032.568a2 2 0 0 0-.155 3.8l1.617.6',
        key: 'n5lnwz',
      },
    ],
    ['path', { d: 'M4 12.006A1 1 0 0 1 4.994 11H19a1 1 0 0 1 1 1v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z', key: '1vaooh' }],
  ],
  toolbox: [
    ['path', { d: 'M16 12v4', key: 'vf1vip' }],
    ['path', { d: 'M16 6V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2', key: '1ksdt3' }],
    [
      'path',
      {
        d: 'M17 6a2 2 0 0 1 1.414.586l3 3A2 2 0 0 1 22 11v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 .586-1.414l3-3A2 2 0 0 1 7 6z',
        key: '1tm6qs',
      },
    ],
    ['path', { d: 'M2 14h20', key: 'myj16y' }],
    ['path', { d: 'M8 12v4', key: '1w4uao' }],
  ],
  'toothbrush-sparkles': [
    ['path', { d: 'M10 3H8', key: 'mzdi2d' }],
    ['path', { d: 'M14.586 11.414 22 4', key: 'swnl64' }],
    ['path', { d: 'M15 11a8 8 0 0 1-.429.4', key: '1qqyny' }],
    [
      'path',
      {
        d: 'm2 22 7-7c1.857-1.857 3.714-1.99 5.571-3.6l-1.985-1.986A2 2 0 0 1 14 6a2 2 0 0 1 2-2 2 2 0 0 1 3.262-1.552l2.152 2.138',
        key: '1rnbtf',
      },
    ],
    ['path', { d: 'M20 15v4', key: 'nmhudv' }],
    ['path', { d: 'M22 17h-4', key: '1sj068' }],
    ['path', { d: 'M4 5v4', key: '13jjxc' }],
    ['path', { d: 'M6 7H2', key: '8zbtv0' }],
    ['path', { d: 'M9 2v2', key: '165o2o' }],
  ],
  toothbrush: [
    ['path', { d: 'M15 11c-2 2-4 2-6 4l-7 7', key: '887gyg' }],
    [
      'path',
      {
        d: 'm22 4-7.414 7.414-2-2A2 2 0 0 1 14 6c0-.512.196-1.024.586-1.414A2 2 0 0 1 16 4a2 2 0 0 1 3.262-1.552l2.152 2.138',
        key: 'cbxvtd',
      },
    ],
  ],
  tornado: [
    ['path', { d: 'M21 4H3', key: '1hwok0' }],
    ['path', { d: 'M18 8H6', key: '41n648' }],
    ['path', { d: 'M19 12H9', key: '1g4lpz' }],
    ['path', { d: 'M16 16h-6', key: '1j5d54' }],
    ['path', { d: 'M11 20H9', key: '39obr8' }],
  ],
  torus: [
    ['ellipse', { cx: '12', cy: '11', rx: '3', ry: '2', key: '1b2qxu' }],
    ['ellipse', { cx: '12', cy: '12.5', rx: '10', ry: '8.5', key: 'h8emeu' }],
  ],
  'touchpad-off': [
    ['path', { d: 'M12 20v-6', key: '1rm09r' }],
    ['path', { d: 'M19.656 14H22', key: '170xzr' }],
    ['path', { d: 'M2 14h12', key: 'd8icqz' }],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
    ['path', { d: 'M20 20H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2', key: 's23sx2' }],
    ['path', { d: 'M9.656 4H20a2 2 0 0 1 2 2v10.344', key: 'ovjcvl' }],
  ],
  touchpad: [
    ['rect', { width: '20', height: '16', x: '2', y: '4', rx: '2', key: '18n3k1' }],
    ['path', { d: 'M2 14h20', key: 'myj16y' }],
    ['path', { d: 'M12 20v-6', key: '1rm09r' }],
  ],
  'towel-rack': [
    ['path', { d: 'M22 7h-2', key: '1okbx2' }],
    [
      'path',
      {
        d: 'M6.5 3h11A2.5 2.5 0 0 1 20 5.5V20a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1V5.5a1 1 0 0 0-5 0V17a1 1 0 0 0 1 1h4',
        key: 'kc32tg',
      },
    ],
    ['path', { d: 'M9 7H2', key: 'ahf7b7' }],
  ],
  'tower-control': [
    ['path', { d: 'M18.2 12.27 20 6H4l1.8 6.27a1 1 0 0 0 .95.73h10.5a1 1 0 0 0 .96-.73Z', key: '1pledb' }],
    ['path', { d: 'M8 13v9', key: 'hmv0ci' }],
    ['path', { d: 'M16 22v-9', key: 'ylnf1u' }],
    ['path', { d: 'm9 6 1 7', key: 'dpdgam' }],
    ['path', { d: 'm15 6-1 7', key: 'ls7zgu' }],
    ['path', { d: 'M12 6V2', key: '1pj48d' }],
    ['path', { d: 'M13 2h-2', key: 'mj6ths' }],
  ],
  'toy-brick': [
    ['rect', { width: '18', height: '12', x: '3', y: '8', rx: '1', key: '158fvp' }],
    ['path', { d: 'M10 8V5c0-.6-.4-1-1-1H6a1 1 0 0 0-1 1v3', key: 's0042v' }],
    ['path', { d: 'M19 8V5c0-.6-.4-1-1-1h-3a1 1 0 0 0-1 1v3', key: '9wmeh2' }],
  ],
  tractor: [
    ['path', { d: 'm10 11 11 .9a1 1 0 0 1 .8 1.1l-.665 4.158a1 1 0 0 1-.988.842H20', key: 'she1j9' }],
    ['path', { d: 'M16 18h-5', key: 'bq60fd' }],
    ['path', { d: 'M18 5a1 1 0 0 0-1 1v5.573', key: '1kv8ia' }],
    ['path', { d: 'M3 4h8.129a1 1 0 0 1 .99.863L13 11.246', key: '1q1ert' }],
    ['path', { d: 'M4 11V4', key: '9ft8pt' }],
    ['path', { d: 'M7 15h.01', key: 'k5ht0j' }],
    ['path', { d: 'M8 10.1V4', key: '1jgyzo' }],
    ['circle', { cx: '18', cy: '18', r: '2', key: '1emm8v' }],
    ['circle', { cx: '7', cy: '15', r: '5', key: 'ddtuc' }],
  ],
  'traffic-cone': [
    ['path', { d: 'M16.05 10.966a5 2.5 0 0 1-8.1 0', key: 'm5jpwb' }],
    [
      'path',
      {
        d: 'm16.923 14.049 4.48 2.04a1 1 0 0 1 .001 1.831l-8.574 3.9a2 2 0 0 1-1.66 0l-8.574-3.91a1 1 0 0 1 0-1.83l4.484-2.04',
        key: 'rbg3g8',
      },
    ],
    ['path', { d: 'M16.949 14.14a5 2.5 0 1 1-9.9 0L10.063 3.5a2 2 0 0 1 3.874 0z', key: 'vap8c8' }],
    ['path', { d: 'M9.194 6.57a5 2.5 0 0 0 5.61 0', key: '15hn5c' }],
  ],
  trailer: [
    ['path', { d: 'M10 11.341V10', key: '1vu6ku' }],
    ['path', { d: 'M14 13v-3', key: 'ywspeg' }],
    ['path', { d: 'M18 17V8a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2', key: '1dtjuk' }],
    ['path', { d: 'M22 15v1a1 1 0 0 1-1 1H10', key: 'hgosg' }],
    ['path', { d: 'M6 11.341V10', key: '1dkezj' }],
    ['circle', { cx: '8', cy: '17', r: '2', key: '5kbc0u' }],
  ],
  'train-front-tunnel': [
    ['path', { d: 'M2 22V12a10 10 0 1 1 20 0v10', key: 'o0fyp0' }],
    ['path', { d: 'M15 6.8v1.4a3 2.8 0 1 1-6 0V6.8', key: 'm8q3n9' }],
    ['path', { d: 'M10 15h.01', key: '44in9x' }],
    ['path', { d: 'M14 15h.01', key: '5mohn5' }],
    ['path', { d: 'M10 19a4 4 0 0 1-4-4v-3a6 6 0 1 1 12 0v3a4 4 0 0 1-4 4Z', key: 'hckbmu' }],
    ['path', { d: 'm9 19-2 3', key: 'iij7hm' }],
    ['path', { d: 'm15 19 2 3', key: 'npx8sa' }],
  ],
  'train-front': [
    ['path', { d: 'M8 3.1V7a4 4 0 0 0 8 0V3.1', key: '1v71zp' }],
    ['path', { d: 'm9 15-1-1', key: '1yrq24' }],
    ['path', { d: 'm15 15 1-1', key: '1t0d6s' }],
    ['path', { d: 'M9 19c-2.8 0-5-2.2-5-5v-4a8 8 0 0 1 16 0v4c0 2.8-2.2 5-5 5Z', key: '1p0hjs' }],
    ['path', { d: 'm8 19-2 3', key: '13i0xs' }],
    ['path', { d: 'm16 19 2 3', key: 'xo31yx' }],
  ],
  'train-high-speed': [
    ['path', { d: 'M2 21h20', key: '1nyx9w' }],
    ['path', { d: 'M2 3c4 0 11 0 18 7 2 2 4 7-2 7H2', key: 'eq4jce' }],
    ['path', { d: 'M2 9h3a1 1 0 0 1 0 4H2', key: 'e5k8tl' }],
    ['path', { d: 'M9 4c0 4 3 7 11 7', key: '5witbi' }],
  ],
  'train-track': [
    ['path', { d: 'M2 17 17 2', key: '18b09t' }],
    ['path', { d: 'm2 14 8 8', key: '1gv9hu' }],
    ['path', { d: 'm5 11 8 8', key: '189pqp' }],
    ['path', { d: 'm8 8 8 8', key: '1imecy' }],
    ['path', { d: 'm11 5 8 8', key: 'ummqn6' }],
    ['path', { d: 'm14 2 8 8', key: '1vk7dn' }],
    ['path', { d: 'M7 22 22 7', key: '15mb1i' }],
  ],
  'tram-front': [
    ['rect', { width: '16', height: '16', x: '4', y: '3', rx: '2', key: '1wxw4b' }],
    ['path', { d: 'M4 11h16', key: 'mpoxn0' }],
    ['path', { d: 'M12 3v8', key: '1h2ygw' }],
    ['path', { d: 'm8 19-2 3', key: '13i0xs' }],
    ['path', { d: 'm18 22-2-3', key: '1p0ohu' }],
    ['path', { d: 'M8 15h.01', key: 'a7atzg' }],
    ['path', { d: 'M16 15h.01', key: 'rnfrdf' }],
  ],
  transgender: [
    ['path', { d: 'M12 16v6', key: 'c8a4gj' }],
    ['path', { d: 'M14 20h-4', key: 'm8m19d' }],
    ['path', { d: 'M18 2h4v4', key: '1341mj' }],
    ['path', { d: 'm2 2 7.17 7.17', key: '13q8l2' }],
    ['path', { d: 'M2 5.355V2h3.357', key: '18136r' }],
    ['path', { d: 'm22 2-7.17 7.17', key: '1epvy4' }],
    ['path', { d: 'M8 5 5 8', key: 'mgbjhz' }],
    ['circle', { cx: '12', cy: '12', r: '4', key: '4exip2' }],
  ],
  'trash-leaf': [
    ['path', { d: 'M10 11v3.123', key: 'lxw64t' }],
    ['path', { d: 'M12 22c0-1.333.84-2.382 2.31-2.667 1.1-.213 2.236-.889 2.69-1.333', key: '1d63ua' }],
    ['path', { d: 'M14 11h.01', key: 'bk4yqd' }],
    [
      'path',
      {
        d: 'M17 22a4 4 0 0 1-.847-7.91c2.723-.587 3.621-.885 4.568-1.996a.253.253 0 0 1 .426.053c.46 1.067.853 2.459.853 4.353 0 3-2.239 5.5-5 5.5',
        key: '8azyw0',
      },
    ],
    ['path', { d: 'M19 6v2.483', key: '1cnkyx' }],
    ['path', { d: 'M3 6h18', key: 'd0wm0j' }],
    ['path', { d: 'M8 22H7a2 2 0 0 1-2-2V6', key: 'ykidfk' }],
    ['path', { d: 'M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2', key: 'e791ji' }],
  ],
  'trash-off': [
    ['path', { d: 'M10 11v6', key: 'nco0om' }],
    ['path', { d: 'M14 17v-3', key: '14u96h' }],
    ['path', { d: 'M16 6V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-1.576.768', key: '8qxdk4' }],
    ['path', { d: 'M19 6v7.344', key: 'q0pkd1' }],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
    ['path', { d: 'M21 6h-9.344', key: 'pvjear' }],
    ['path', { d: 'M3 6h3', key: '155dbl' }],
    ['path', { d: 'M5 6v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-1', key: '1bxo5m' }],
  ],
  trash: [
    ['path', { d: 'M10 11v6', key: 'nco0om' }],
    ['path', { d: 'M14 11v6', key: 'outv1u' }],
    ['path', { d: 'M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6', key: 'miytrc' }],
    ['path', { d: 'M3 6h18', key: 'd0wm0j' }],
    ['path', { d: 'M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2', key: 'e791ji' }],
  ],
  'tree-deciduous': [
    [
      'path',
      {
        d: 'M8 19a4 4 0 0 1-2.24-7.32A3.5 3.5 0 0 1 9 6.03V6a3 3 0 1 1 6 0v.04a3.5 3.5 0 0 1 3.24 5.65A4 4 0 0 1 16 19Z',
        key: 'oadzkq',
      },
    ],
    ['path', { d: 'M12 19v3', key: 'npa21l' }],
  ],
  'tree-palm': [
    ['path', { d: 'M13 8c0-2.76-2.46-5-5.5-5S2 5.24 2 8h2l1-1 1 1h4', key: 'foxbe7' }],
    ['path', { d: 'M13 7.14A5.82 5.82 0 0 1 16.5 6c3.04 0 5.5 2.24 5.5 5h-3l-1-1-1 1h-3', key: '18arnh' }],
    [
      'path',
      {
        d: 'M5.89 9.71c-2.15 2.15-2.3 5.47-.35 7.43l4.24-4.25.7-.7.71-.71 2.12-2.12c-1.95-1.96-5.27-1.8-7.42.35',
        key: 'ywahnh',
      },
    ],
    ['path', { d: 'M11 15.5c.5 2.5-.17 4.5-1 6.5h4c2-5.5-.5-12-1-14', key: 'ft0feo' }],
  ],
  'tree-pine': [
    [
      'path',
      {
        d: 'm17 14 3 3.3a1 1 0 0 1-.7 1.7H4.7a1 1 0 0 1-.7-1.7L7 14h-.3a1 1 0 0 1-.7-1.7L9 9h-.2A1 1 0 0 1 8 7.3L12 3l4 4.3a1 1 0 0 1-.8 1.7H15l3 3.3a1 1 0 0 1-.7 1.7z',
        key: '1r03ky',
      },
    ],
    ['path', { d: 'M12 22v-3', key: 'kmzjlo' }],
  ],
  trees: [
    ['path', { d: 'M10 10v.2A3 3 0 0 1 8.9 16H5a3 3 0 0 1-1-5.8V10a3 3 0 0 1 6 0', key: 'wtc0yj' }],
    ['path', { d: 'M7 16v6', key: '1a82de' }],
    ['path', { d: 'M13 19v3', key: '13sx9i' }],
    [
      'path',
      {
        d: 'M12 19h8.3a1 1 0 0 0 .7-1.7L18 14h.3a1 1 0 0 0 .7-1.7L16 9h.2a1 1 0 0 0 .8-1.7L13 3l-1.4 1.5',
        key: '1sj9kv',
      },
    ],
  ],
  'trending-down': [
    ['path', { d: 'M16 17h6v-6', key: 't6n2it' }],
    ['path', { d: 'm22 17-8.5-8.5-5 5L2 7', key: 'x473p' }],
  ],
  'trending-up-down': [
    ['path', { d: 'M14.828 14.828 21 21', key: 'ar5fw7' }],
    ['path', { d: 'M21 16v5h-5', key: '1ck2sf' }],
    ['path', { d: 'm21 3-9 9-4-4-6 6', key: '1h02xo' }],
    ['path', { d: 'M21 8V3h-5', key: '1qoq8a' }],
  ],
  'trending-up': [
    ['path', { d: 'M16 7h6v6', key: 'box55l' }],
    ['path', { d: 'm22 7-8.5 8.5-5-5L2 17', key: '1t1m79' }],
  ],
  'triangle-dashed': [
    ['path', { d: 'M10.17 4.193a2 2 0 0 1 3.666.013', key: 'pltmmw' }],
    ['path', { d: 'M14 21h2', key: 'v4qezv' }],
    ['path', { d: 'm15.874 7.743 1 1.732', key: '10m0iw' }],
    ['path', { d: 'm18.849 12.952 1 1.732', key: 'zadnam' }],
    ['path', { d: 'M21.824 18.18a2 2 0 0 1-1.835 2.824', key: 'fvwuk4' }],
    ['path', { d: 'M4.024 21a2 2 0 0 1-1.839-2.839', key: '1e1kah' }],
    ['path', { d: 'm5.136 12.952-1 1.732', key: '1u4ldi' }],
    ['path', { d: 'M8 21h2', key: 'i9zjee' }],
    ['path', { d: 'm8.102 7.743-1 1.732', key: '1zzo4u' }],
  ],
  'triangle-exclamation-point': [
    ['path', { d: 'm21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3', key: 'wmoenq' }],
    ['path', { d: 'M12 9v4', key: 'juzpu7' }],
    ['path', { d: 'M12 17h.01', key: 'p32p05' }],
  ],
  'triangle-right': [
    ['path', { d: 'M22 18a2 2 0 0 1-2 2H3c-1.1 0-1.3-.6-.4-1.3L20.4 4.3c.9-.7 1.6-.4 1.6.7Z', key: '183wce' }],
  ],
  triangle: [['path', { d: 'M13.73 4a2 2 0 0 0-3.46 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z', key: '14u9p9' }]],
  trophy: [
    ['path', { d: 'M10 14.66V17a1 1 0 0 1-1 1 2 2 0 0 0-2 2v2', key: 'pwuv1l' }],
    ['path', { d: 'M14 14.66V17a1 1 0 0 0 1 1 2 2 0 0 1 2 2v2', key: '1y54w1' }],
    ['path', { d: 'M17.916 10H19.5A2.5 2.5 0 0 0 22 7.5V5a1 1 0 0 0-1-1h-3', key: 'e30mpu' }],
    ['path', { d: 'M4 22h16', key: '57wxv0' }],
    ['path', { d: 'M6 9a6 6 0 0 0 12 0V3a1 1 0 0 0-1-1H7a1 1 0 0 0-1 1z', key: '1mhfuq' }],
    ['path', { d: 'M6.084 10H4.5A2.5 2.5 0 0 1 2 7.5V5a1 1 0 0 1 1-1h3', key: 'i0yafy' }],
  ],
  'truck-electric': [
    ['path', { d: 'M14 19V7a2 2 0 0 0-2-2H9', key: '15peso' }],
    ['path', { d: 'M15 19H9', key: '18q6dt' }],
    ['path', { d: 'M19 19h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.62L18.3 9.38a1 1 0 0 0-.78-.38H14', key: '1dkp3j' }],
    ['path', { d: 'M2 13v5a1 1 0 0 0 1 1h2', key: 'pkmmzz' }],
    ['path', { d: 'M4 3 2.15 5.15a.495.495 0 0 0 .35.86h2.15a.47.47 0 0 1 .35.86L3 9.02', key: '1n26pd' }],
    ['circle', { cx: '17', cy: '19', r: '2', key: '1nxcgd' }],
    ['circle', { cx: '7', cy: '19', r: '2', key: 'gzo7y7' }],
  ],
  truck: [
    ['path', { d: 'M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2', key: 'wrbu53' }],
    ['path', { d: 'M15 18H9', key: '1lyqi6' }],
    ['path', { d: 'M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14', key: 'lysw3i' }],
    ['circle', { cx: '17', cy: '18', r: '2', key: '332jqn' }],
    ['circle', { cx: '7', cy: '18', r: '2', key: '19iecd' }],
  ],
  'tube-lotion': [
    ['path', { d: 'M15 18v3a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1v-3', key: 'b580kr' }],
    [
      'path',
      {
        d: 'M17 2a2 2 0 0 1 1.6 3.2A8 8 0 0 0 17 10v6a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2v-6a8 8 0 0 0-1.6-4.8A2 2 0 0 1 7 2z',
        key: 'ih942v',
      },
    ],
    ['path', { d: 'M7 10a6.47 6.47 0 0 1 5 0 6.47 6.47 0 0 0 5 0', key: '1fwxph' }],
  ],
  'turkish-lira': [
    ['path', { d: 'm14 10-8 4', key: 'q2jxyq' }],
    ['path', { d: 'M14 5 6 9', key: '3luqa0' }],
    ['path', { d: 'M18 12a8 8 0 0 1-7.003 7.937c-.547.07-.997-.385-.997-.937V4', key: '11ubp2' }],
  ],
  turntable: [
    ['path', { d: 'M10 12.01h.01', key: '7rp0yl' }],
    ['path', { d: 'M18 8v4a8 8 0 0 1-1.07 4', key: '1st48v' }],
    ['circle', { cx: '10', cy: '12', r: '4', key: '19levz' }],
    ['rect', { x: '2', y: '4', width: '20', height: '16', rx: '2', key: 'izxlao' }],
  ],
  turtle: [
    [
      'path',
      {
        d: 'm12 10 2 4v3a1 1 0 0 0 1 1h2a1 1 0 0 0 1-1v-3a8 8 0 1 0-16 0v3a1 1 0 0 0 1 1h2a1 1 0 0 0 1-1v-3l2-4z',
        key: '16y8dz',
      },
    ],
    ['path', { d: 'M4.82 7.9 8 10', key: 'm9wose' }],
    ['path', { d: 'M15.18 7.9 12 10', key: 'p8dp2u' }],
    ['path', { d: 'M16.93 10H20a2 2 0 0 1 0 4H2', key: '12nsm7' }],
  ],
  'tv-minimal-play': [
    [
      'path',
      {
        d: 'M15.033 9.44a.647.647 0 0 1 0 1.12l-4.065 2.352a.645.645 0 0 1-.968-.56V7.648a.645.645 0 0 1 .967-.56z',
        key: 'vbtd3f',
      },
    ],
    ['path', { d: 'M7 21h10', key: '1b0cd5' }],
    ['rect', { width: '20', height: '14', x: '2', y: '3', rx: '2', key: '48i651' }],
  ],
  'tv-minimal': [
    ['path', { d: 'M7 21h10', key: '1b0cd5' }],
    ['rect', { width: '20', height: '14', x: '2', y: '3', rx: '2', key: '48i651' }],
  ],
  tv: [
    ['path', { d: 'm17 2-5 5-5-5', key: '16satq' }],
    ['rect', { width: '20', height: '15', x: '2', y: '7', rx: '2', key: '1e6viu' }],
  ],
  'type-outline': [
    [
      'path',
      {
        d: 'M14 16.5a.5.5 0 0 0 .5.5h.5a2 2 0 0 1 0 4H9a2 2 0 0 1 0-4h.5a.5.5 0 0 0 .5-.5v-9a.5.5 0 0 0-.5-.5h-3a.5.5 0 0 0-.5.5V8a2 2 0 0 1-4 0V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v3a2 2 0 0 1-4 0v-.5a.5.5 0 0 0-.5-.5h-3a.5.5 0 0 0-.5.5Z',
        key: '1reda3',
      },
    ],
  ],
  type: [
    ['path', { d: 'M12 4v16', key: '1654pz' }],
    ['path', { d: 'M4 7V5a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v2', key: 'e0r10z' }],
    ['path', { d: 'M9 20h6', key: 's66wpe' }],
  ],
  'umbrella-off': [
    ['path', { d: 'M12 13v7a2 2 0 0 0 4 0', key: 'rpgb42' }],
    ['path', { d: 'M12 2v2', key: 'tus03m' }],
    ['path', { d: 'M18.656 13h2.336a1 1 0 0 0 .97-1.274 10.284 10.284 0 0 0-12.07-7.51', key: 'yawknk' }],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
    ['path', { d: 'M5.961 5.957a10.28 10.28 0 0 0-3.922 5.769A1 1 0 0 0 3 13h10', key: '5sfalc' }],
  ],
  umbrella: [
    ['path', { d: 'M12 13v7a2 2 0 0 0 4 0', key: 'rpgb42' }],
    ['path', { d: 'M12 2v2', key: 'tus03m' }],
    ['path', { d: 'M20.992 13a1 1 0 0 0 .97-1.274 10.284 10.284 0 0 0-19.923 0A1 1 0 0 0 3 13z', key: '124nyo' }],
  ],
  underline: [
    ['path', { d: 'M6 4v6a6 6 0 0 0 12 0V4', key: '9kb039' }],
    ['line', { x1: '4', x2: '20', y1: '20', y2: '20', key: 'nun2al' }],
  ],
  'undo-2': [
    ['path', { d: 'M9 14 4 9l5-5', key: '102s5s' }],
    ['path', { d: 'M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5 5.5 5.5 0 0 1-5.5 5.5H11', key: '1hiwst' }],
  ],
  'undo-dot': [
    ['path', { d: 'M21 17a9 9 0 0 0-15-6.7L3 13', key: '8mp6z9' }],
    ['path', { d: 'M3 7v6h6', key: '1v2h90' }],
    ['circle', { cx: '12', cy: '17', r: '1', key: '1ixnty' }],
  ],
  undo: [
    ['path', { d: 'M3 7v6h6', key: '1v2h90' }],
    ['path', { d: 'M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13', key: '1r6uu6' }],
  ],
  ungroup: [
    ['rect', { x: '11', y: '14', width: '10', height: '7', rx: '2', key: 'nfm8rk' }],
    ['rect', { x: '3', y: '3', width: '10', height: '7', rx: '2', key: '1ljebb' }],
  ],
  university: [
    ['path', { d: 'M14 21v-3a2 2 0 0 0-4 0v3', key: '1rgiei' }],
    ['path', { d: 'M18 12h.01', key: 'yjnet6' }],
    ['path', { d: 'M18 16h.01', key: 'plv8zi' }],
    [
      'path',
      {
        d: 'M22 7a1 1 0 0 0-1-1h-2a2 2 0 0 1-1.143-.359L13.143 2.36a2 2 0 0 0-2.286-.001L6.143 5.64A2 2 0 0 1 5 6H3a1 1 0 0 0-1 1v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2z',
        key: '1ogmi3',
      },
    ],
    ['path', { d: 'M6 12h.01', key: 'c2rlol' }],
    ['path', { d: 'M6 16h.01', key: '1pmjb7' }],
    ['circle', { cx: '12', cy: '10', r: '2', key: '1yojzk' }],
  ],
  unplug: [
    ['path', { d: 'm19 5 3-3', key: 'yk6iyv' }],
    ['path', { d: 'm2 22 3-3', key: '19mgm9' }],
    ['path', { d: 'M6.3 20.3a2.4 2.4 0 0 0 3.4 0L12 18l-6-6-2.3 2.3a2.4 2.4 0 0 0 0 3.4Z', key: 'goz73y' }],
    ['path', { d: 'M7.5 13.5 10 11', key: '7xgeeb' }],
    ['path', { d: 'M10.5 16.5 13 14', key: '10btkg' }],
    ['path', { d: 'm12 6 6 6 2.3-2.3a2.4 2.4 0 0 0 0-3.4l-2.6-2.6a2.4 2.4 0 0 0-3.4 0Z', key: '1snsnr' }],
  ],
  upload: [
    ['path', { d: 'M12 3v12', key: '1x0j5s' }],
    ['path', { d: 'm17 8-5-5-5 5', key: '7q97r8' }],
    ['path', { d: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4', key: 'ih7n3h' }],
  ],
  'usb-c-port': [
    ['path', { d: 'M6 12h12', key: '8npq4p' }],
    ['rect', { x: '2', y: '8', width: '20', height: '8', rx: '4', key: '86l77p' }],
  ],
  usb: [
    ['circle', { cx: '10', cy: '7', r: '1', key: 'dypaad' }],
    ['circle', { cx: '4', cy: '20', r: '1', key: '22iqad' }],
    ['path', { d: 'M4.7 19.3 19 5', key: '1enqfc' }],
    ['path', { d: 'm21 3-3 1 2 2Z', key: 'd3ov82' }],
    ['path', { d: 'M9.26 7.68 5 12l2 5', key: '1esawj' }],
    ['path', { d: 'm10 14 5 2 3.5-3.5', key: 'v8oal5' }],
    ['path', { d: 'm18 12 1-1 1 1-1 1Z', key: '1bh22v' }],
  ],
  'user-check': [
    ['path', { d: 'm16 11 2 2 4-4', key: '9rsbq5' }],
    ['path', { d: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2', key: '1yyitq' }],
    ['circle', { cx: '9', cy: '7', r: '4', key: 'nufk8' }],
  ],
  'user-cog': [
    ['path', { d: 'M10 15H6a4 4 0 0 0-4 4v2', key: '1nfge6' }],
    ['path', { d: 'm14.305 16.53.923-.382', key: '1itpsq' }],
    ['path', { d: 'm15.228 13.852-.923-.383', key: 'eplpkm' }],
    ['path', { d: 'm16.852 12.228-.383-.923', key: '13v3q0' }],
    ['path', { d: 'm16.852 17.772-.383.924', key: '1i8mnm' }],
    ['path', { d: 'm19.148 12.228.383-.923', key: '1q8j1v' }],
    ['path', { d: 'm19.53 18.696-.382-.924', key: 'vk1qj3' }],
    ['path', { d: 'm20.772 13.852.924-.383', key: 'n880s0' }],
    ['path', { d: 'm20.772 16.148.924.383', key: '1g6xey' }],
    ['circle', { cx: '18', cy: '15', r: '3', key: 'gjjjvw' }],
    ['circle', { cx: '9', cy: '7', r: '4', key: 'nufk8' }],
  ],
  'user-exclamation-point': [
    ['path', { d: 'M15 15H9a4 4 0 0 0-4 4v2', key: '17r6n9' }],
    ['path', { d: 'M18.988 13v4', key: 'd427d' }],
    ['path', { d: 'M18.988 21h.01', key: '1jtj2q' }],
    ['circle', { cx: '12', cy: '7', r: '4', key: '17ys0d' }],
  ],
  'user-group': [
    ['path', { d: 'M17 21v-1a2 2 0 0 0-2-2H9a2 2 0 0 0-2 2v1', key: '1lxiwe' }],
    ['path', { d: 'M19 10h1a2 2 0 0 1 2 2v1', key: '684bxs' }],
    ['path', { d: 'M5 10H4a2 2 0 0 0-2 2v1', key: '1ckjfy' }],
    ['circle', { cx: '12', cy: '11', r: '3', key: 'itu57m' }],
    ['circle', { cx: '18', cy: '4', r: '2', key: 'bubz31' }],
    ['circle', { cx: '6', cy: '4', r: '2', key: 'lisof6' }],
  ],
  'user-key': [
    ['path', { d: 'M20 11v6', key: 'd77pzp' }],
    ['path', { d: 'M20 13h2', key: '16rner' }],
    ['path', { d: 'M3 21v-2a4 4 0 0 1 4-4h6a4 4 0 0 1 2.072.578', key: '1yxgtw' }],
    ['circle', { cx: '10', cy: '7', r: '4', key: 'e45bow' }],
    ['circle', { cx: '20', cy: '19', r: '2', key: '1obnsp' }],
  ],
  'user-lock': [
    ['path', { d: 'M19 16v-2a2 2 0 0 0-4 0v2', key: '17sujf' }],
    ['path', { d: 'M9.5 15H7a4 4 0 0 0-4 4v2', key: '9it25y' }],
    ['circle', { cx: '10', cy: '7', r: '4', key: 'e45bow' }],
    ['rect', { x: '13', y: '16', width: '8', height: '5', rx: '.899', key: 'ur80nz' }],
  ],
  'user-minus': [
    ['path', { d: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2', key: '1yyitq' }],
    ['circle', { cx: '9', cy: '7', r: '4', key: 'nufk8' }],
    ['line', { x1: '22', x2: '16', y1: '11', y2: '11', key: '1shjgl' }],
  ],
  'user-pen': [
    ['path', { d: 'M11.5 15H7a4 4 0 0 0-4 4v2', key: '15lzij' }],
    [
      'path',
      {
        d: 'M21.378 16.626a1 1 0 0 0-3.004-3.004l-4.01 4.012a2 2 0 0 0-.506.854l-.837 2.87a.5.5 0 0 0 .62.62l2.87-.837a2 2 0 0 0 .854-.506z',
        key: '1817ys',
      },
    ],
    ['circle', { cx: '10', cy: '7', r: '4', key: 'e45bow' }],
  ],
  'user-plus': [
    ['path', { d: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2', key: '1yyitq' }],
    ['circle', { cx: '9', cy: '7', r: '4', key: 'nufk8' }],
    ['line', { x1: '19', x2: '19', y1: '8', y2: '14', key: '1bvyxn' }],
    ['line', { x1: '22', x2: '16', y1: '11', y2: '11', key: '1shjgl' }],
  ],
  'user-round-arrow-left': [
    ['path', { d: 'm19 16-3 3', key: 'lp3y45' }],
    ['path', { d: 'M2 21a8 8 0 0 1 12.664-6.5', key: '1ap0vn' }],
    ['path', { d: 'M22 19h-6l3 3', key: '13fjle' }],
    ['circle', { cx: '10', cy: '8', r: '5', key: 'o932ke' }],
  ],
  'user-round-check': [
    ['path', { d: 'M2 21a8 8 0 0 1 13.292-6', key: 'bjp14o' }],
    ['circle', { cx: '10', cy: '8', r: '5', key: 'o932ke' }],
    ['path', { d: 'm16 19 2 2 4-4', key: '1b14m6' }],
  ],
  'user-round-clock': [
    ['path', { d: 'M17 15.5v1.7l1 .625', key: '100ewj' }],
    ['path', { d: 'M2 21a8 8 0 0 1 6.898-7.924', key: 'w57ivw' }],
    ['path', { d: 'M8.987 12.897a5 5 0 1 1 6.008-4.673', key: '1pan1l' }],
    ['circle', { cx: '17', cy: '17', r: '5', key: '1op1d2' }],
  ],
  'user-round-cog': [
    ['path', { d: 'm14.305 19.53.923-.382', key: '3m78fa' }],
    ['path', { d: 'm15.228 16.852-.923-.383', key: 'npixar' }],
    ['path', { d: 'm16.852 15.228-.383-.923', key: '5xggr7' }],
    ['path', { d: 'm16.852 20.772-.383.924', key: 'dpfhf9' }],
    ['path', { d: 'm19.148 15.228.383-.923', key: '1reyyz' }],
    ['path', { d: 'm19.53 21.696-.382-.924', key: '1goivc' }],
    ['path', { d: 'M2 21a8 8 0 0 1 10.434-7.62', key: '1yezr2' }],
    ['path', { d: 'm20.772 16.852.924-.383', key: 'htqkph' }],
    ['path', { d: 'm20.772 19.148.924.383', key: '9w9pjp' }],
    ['circle', { cx: '10', cy: '8', r: '5', key: 'o932ke' }],
    ['circle', { cx: '18', cy: '18', r: '3', key: '1xkwt0' }],
  ],
  'user-round-exclamation-point': [
    ['path', { d: 'M19.99 13v4', key: '1eo7a3' }],
    ['path', { d: 'M19.99 21H20', key: 'dugee0' }],
    ['path', { d: 'M4 21a8 8 0 0 1 11.99-6.934', key: '1g65ea' }],
    ['circle', { cx: '12', cy: '8', r: '5', key: '1hypcn' }],
  ],
  'user-round-group': [
    ['path', { d: 'M17 21a5 5 0 0 0-10 0', key: 'vg3bkv' }],
    ['path', { d: 'M22 10.5a3.5 3.5 0 0 0-5.507-2.868', key: '1gy38f' }],
    ['path', { d: 'M7.507 7.632A3.5 3.5 0 0 0 2 10.5', key: '18i6bq' }],
    ['circle', { cx: '12', cy: '13', r: '3', key: '1vg3eu' }],
    ['circle', { cx: '18.5', cy: '4.5', r: '2.5', key: '1ona2d' }],
    ['circle', { cx: '5.5', cy: '4.5', r: '2.5', key: '1sh5th' }],
  ],
  'user-round-key': [
    ['path', { d: 'M19 11v6', key: 'rcqigv' }],
    ['path', { d: 'M19 13h2', key: '1gch44' }],
    ['path', { d: 'M2 21a8 8 0 0 1 12.868-6.349', key: '1lryzn' }],
    ['circle', { cx: '10', cy: '8', r: '5', key: 'o932ke' }],
    ['circle', { cx: '19', cy: '19', r: '2', key: '17f5cg' }],
  ],
  'user-round-minus': [
    ['path', { d: 'M2 21a8 8 0 0 1 13.292-6', key: 'bjp14o' }],
    ['circle', { cx: '10', cy: '8', r: '5', key: 'o932ke' }],
    ['path', { d: 'M22 19h-6', key: 'vcuq98' }],
  ],
  'user-round-pen': [
    ['path', { d: 'M2 21a8 8 0 0 1 10.821-7.487', key: '1c8h7z' }],
    [
      'path',
      {
        d: 'M21.378 16.626a1 1 0 0 0-3.004-3.004l-4.01 4.012a2 2 0 0 0-.506.854l-.837 2.87a.5.5 0 0 0 .62.62l2.87-.837a2 2 0 0 0 .854-.506z',
        key: '1817ys',
      },
    ],
    ['circle', { cx: '10', cy: '8', r: '5', key: 'o932ke' }],
  ],
  'user-round-plus': [
    ['path', { d: 'M2 21a8 8 0 0 1 13.292-6', key: 'bjp14o' }],
    ['circle', { cx: '10', cy: '8', r: '5', key: 'o932ke' }],
    ['path', { d: 'M19 16v6', key: 'tddt3s' }],
    ['path', { d: 'M22 19h-6', key: 'vcuq98' }],
  ],
  'user-round-search': [
    ['circle', { cx: '10', cy: '8', r: '5', key: 'o932ke' }],
    ['path', { d: 'M2 21a8 8 0 0 1 10.434-7.62', key: '1yezr2' }],
    ['circle', { cx: '18', cy: '18', r: '3', key: '1xkwt0' }],
    ['path', { d: 'm22 22-1.9-1.9', key: '1e5ubv' }],
  ],
  'user-round-shield': [
    ['path', { d: 'M2 21a8 8 0 0 1 8-8 5 5 0 1 1 4.845-3.759', key: 'oh9qqr' }],
    [
      'path',
      {
        d: 'M22 17.5c0 2.5-1.75 3.75-3.83 4.474a.5.5 0 0 1-.335-.005C15.75 21.25 14 20 14 17.5V14a.5.5 0 0 1 .5-.499c1 0 2.25-.6 3.12-1.36a.6.6 0 0 1 .76-.001c.875.765 2.12 1.36 3.12 1.36a.5.5 0 0 1 .5.5z',
        key: 'k1mb52',
      },
    ],
  ],
  'user-round-star': [
    [
      'path',
      {
        d: 'M16.051 12.616a1 1 0 0 1 1.909.024l.737 1.452a1 1 0 0 0 .737.535l1.634.256a1 1 0 0 1 .588 1.806l-1.172 1.168a1 1 0 0 0-.282.866l.259 1.613a1 1 0 0 1-1.541 1.134l-1.465-.75a1 1 0 0 0-.912 0l-1.465.75a1 1 0 0 1-1.539-1.133l.258-1.613a1 1 0 0 0-.282-.867l-1.156-1.152a1 1 0 0 1 .572-1.822l1.633-.256a1 1 0 0 0 .737-.535z',
        key: 'tuod8t',
      },
    ],
    ['path', { d: 'M2 21a8 8 0 0 1 6.778-7.905', key: 's0gndq' }],
    ['path', { d: 'M8.927 12.885a5 5 0 1 1 6.061-4.535', key: 'k6654v' }],
  ],
  'user-round-stethoscope': [
    ['path', { d: 'M12 21a2 2.5 0 0 1 4 0', key: '1a2efe' }],
    ['path', { d: 'M14 13.258V18.5', key: '1821fo' }],
    ['path', { d: 'M20 21a8 8 0 0 0-16 0', key: 'rfgkzh' }],
    ['path', { d: 'M8 14.08V19', key: '1kr47k' }],
    ['circle', { cx: '12', cy: '8', r: '5', key: '1hypcn' }],
  ],
  'user-round-x': [
    ['path', { d: 'm16.5 16.5 5 5', key: 'zc9lw7' }],
    ['path', { d: 'M2 21a8 8 0 0 1 11.531-7.18', key: 'x5izle' }],
    ['path', { d: 'm21.5 16.5-5 5', key: '1empo3' }],
    ['circle', { cx: '10', cy: '8', r: '5', key: 'o932ke' }],
  ],
  'user-round': [
    ['circle', { cx: '12', cy: '8', r: '5', key: '1hypcn' }],
    ['path', { d: 'M20 21a8 8 0 0 0-16 0', key: 'rfgkzh' }],
  ],
  'user-search': [
    ['circle', { cx: '10', cy: '7', r: '4', key: 'e45bow' }],
    ['path', { d: 'M10.3 15H7a4 4 0 0 0-4 4v2', key: '3bnktk' }],
    ['circle', { cx: '17', cy: '17', r: '3', key: '18b49y' }],
    ['path', { d: 'm21 21-1.9-1.9', key: '1g2n9r' }],
  ],
  'user-shield': [
    ['path', { d: 'M10 15H6a4 4 0 0 0-4 4v2', key: '1nfge6' }],
    [
      'path',
      {
        d: 'M22 17.5c0 2.499-1.75 3.749-3.83 4.474a.5.5 0 0 1-.335-.005c-2.085-.72-3.835-1.97-3.835-4.47V14a.5.5 0 0 1 .5-.499c1 0 2.25-.6 3.12-1.36a.6.6 0 0 1 .76-.001c.875.765 2.12 1.36 3.12 1.36a.5.5 0 0 1 .5.5z',
        key: '16j3tf',
      },
    ],
    ['circle', { cx: '9', cy: '7', r: '4', key: 'nufk8' }],
  ],
  'user-star': [
    [
      'path',
      {
        d: 'M16.051 12.616a1 1 0 0 1 1.909.024l.737 1.452a1 1 0 0 0 .737.535l1.634.256a1 1 0 0 1 .588 1.806l-1.172 1.168a1 1 0 0 0-.282.866l.259 1.613a1 1 0 0 1-1.541 1.134l-1.465-.75a1 1 0 0 0-.912 0l-1.465.75a1 1 0 0 1-1.539-1.133l.258-1.613a1 1 0 0 0-.282-.866l-1.156-1.153a1 1 0 0 1 .572-1.822l1.633-.256a1 1 0 0 0 .737-.535z',
        key: '1m8t9f',
      },
    ],
    ['path', { d: 'M8 15H7a4 4 0 0 0-4 4v2', key: 'l9tmp8' }],
    ['circle', { cx: '10', cy: '7', r: '4', key: 'e45bow' }],
  ],
  'user-x': [
    ['path', { d: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2', key: '1yyitq' }],
    ['circle', { cx: '9', cy: '7', r: '4', key: 'nufk8' }],
    ['line', { x1: '17', x2: '22', y1: '8', y2: '13', key: '3nzzx3' }],
    ['line', { x1: '22', x2: '17', y1: '8', y2: '13', key: '1swrse' }],
  ],
  user: [
    ['path', { d: 'M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2', key: '975kel' }],
    ['circle', { cx: '12', cy: '7', r: '4', key: '17ys0d' }],
  ],
  'users-collaboration': [
    ['path', { d: 'M12.925 3.047a9 9 0 0 1 7.616 6.11', key: 'cw4y5m' }],
    ['path', { d: 'M13 22a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2', key: '467qdg' }],
    ['path', { d: 'M3 12a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2', key: '1nnpc7' }],
    ['path', { d: 'M3.889 15.9a9 9 0 0 0 5.247 4.632', key: 'fqlt3q' }],
    ['circle', { cx: '17', cy: '14', r: '2', key: '1bjkuo' }],
    ['circle', { cx: '7', cy: '4', r: '2', key: 'ra7k3' }],
  ],
  'users-round-collaboration': [
    ['path', { d: 'M20.453 8.911a9 9 0 0 0-6.696-5.738', key: 'gscwwh' }],
    ['path', { d: 'M21 22a4 4 0 0 0-8 0', key: '1n7znx' }],
    ['path', { d: 'M3 12a4 4 0 0 1 7.963-.543', key: '1nd75l' }],
    ['path', { d: 'M3.889 15.9a9 9 0 0 0 5.247 4.632', key: 'fqlt3q' }],
    ['circle', { cx: '17', cy: '15', r: '3', key: '1upz2a' }],
    ['circle', { cx: '7', cy: '5', r: '3', key: 'ka0amb' }],
  ],
  'users-round': [
    ['path', { d: 'M18 21a8 8 0 0 0-16 0', key: '3ypg7q' }],
    ['circle', { cx: '10', cy: '8', r: '5', key: 'o932ke' }],
    ['path', { d: 'M22 20c0-3.37-2-6.5-4-8a5 5 0 0 0-.45-8.3', key: '10s06x' }],
  ],
  users: [
    ['path', { d: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2', key: '1yyitq' }],
    ['path', { d: 'M16 3.128a4 4 0 0 1 0 7.744', key: '16gr8j' }],
    ['path', { d: 'M22 21v-2a4 4 0 0 0-3-3.87', key: 'kshegd' }],
    ['circle', { cx: '9', cy: '7', r: '4', key: 'nufk8' }],
  ],
  'utensils-crossed': [
    ['path', { d: 'm16 2-2.3 2.3a3 3 0 0 0 0 4.2l1.8 1.8a3 3 0 0 0 4.2 0L22 8', key: 'n7qcjb' }],
    ['path', { d: 'M15 15 3.3 3.3a4.2 4.2 0 0 0 0 6l7.3 7.3c.7.7 2 .7 2.8 0zm0 0 7 7', key: '1p8or6' }],
    ['path', { d: 'm2.1 21.8 6.4-6.3', key: 'yn04lh' }],
    ['path', { d: 'm19 5-7 7', key: '194lzd' }],
  ],
  utensils: [
    ['path', { d: 'M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2', key: 'cjf0a3' }],
    ['path', { d: 'M7 2v20', key: '1473qp' }],
    ['path', { d: 'M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2zm0 0v7', key: '1kxujs' }],
  ],
  'utility-pole': [
    ['path', { d: 'M12 2v20', key: 't6zp3m' }],
    ['path', { d: 'M2 5h20', key: '1fs1ex' }],
    ['path', { d: 'M3 3v2', key: '9imdir' }],
    ['path', { d: 'M7 3v2', key: 'n0os7' }],
    ['path', { d: 'M17 3v2', key: '1l2re6' }],
    ['path', { d: 'M21 3v2', key: '1duuac' }],
    ['path', { d: 'm19 5-7 7-7-7', key: '133zxf' }],
  ],
  van: [
    [
      'path',
      {
        d: 'M13 6v5a1 1 0 0 0 1 1h6.102a1 1 0 0 1 .712.298l.898.91a1 1 0 0 1 .288.702V17a1 1 0 0 1-1 1h-3',
        key: 'k3s650',
      },
    ],
    ['path', { d: 'M5 18H3a1 1 0 0 1-1-1V8a2 2 0 0 1 2-2h12c1.1 0 2.1.8 2.4 1.8l1.176 4.2', key: 'fnd93u' }],
    ['path', { d: 'M9 18h5', key: 'lrx6i' }],
    ['circle', { cx: '16', cy: '18', r: '2', key: '1v4tcr' }],
    ['circle', { cx: '7', cy: '18', r: '2', key: '19iecd' }],
  ],
  variable: [
    ['path', { d: 'M8 21s-4-3-4-9 4-9 4-9', key: 'uto9ud' }],
    ['path', { d: 'M16 3s4 3 4 9-4 9-4 9', key: '4w2vsq' }],
    ['line', { x1: '15', x2: '9', y1: '9', y2: '15', key: 'f7djnv' }],
    ['line', { x1: '9', x2: '15', y1: '9', y2: '15', key: '1shsy8' }],
  ],
  vault: [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', key: 'afitv7' }],
    ['circle', { cx: '7.5', cy: '7.5', r: '.5', fill: 'currentColor', key: 'kqv944' }],
    ['path', { d: 'm7.9 7.9 2.7 2.7', key: 'hpeyl3' }],
    ['circle', { cx: '16.5', cy: '7.5', r: '.5', fill: 'currentColor', key: 'w0ekpg' }],
    ['path', { d: 'm13.4 10.6 2.7-2.7', key: '264c1n' }],
    ['circle', { cx: '7.5', cy: '16.5', r: '.5', fill: 'currentColor', key: 'nkw3mc' }],
    ['path', { d: 'm7.9 16.1 2.7-2.7', key: 'p81g5e' }],
    ['circle', { cx: '16.5', cy: '16.5', r: '.5', fill: 'currentColor', key: 'fubopw' }],
    ['path', { d: 'm13.4 13.4 2.7 2.7', key: 'abhel3' }],
    ['circle', { cx: '12', cy: '12', r: '2', key: '1c9p78' }],
  ],
  'vector-polygon': [
    ['path', { d: 'm12.828 4.813 5.344 2.375', key: 'd72xd9' }],
    ['path', { d: 'm15.769 18.153 3.461-8.306', key: '1m86ed' }],
    ['path', { d: 'm5.687 14.074 7.625 4.852', key: '16trhu' }],
    ['path', { d: 'M9.772 5.579 5.228 11.42', key: '1sledj' }],
    ['circle', { cx: '11', cy: '4', r: '2', key: 'vol9p0' }],
    ['circle', { cx: '15', cy: '20', r: '2', key: '1gio96' }],
    ['circle', { cx: '20', cy: '8', r: '2', key: 'auwzcq' }],
    ['circle', { cx: '4', cy: '13', r: '2', key: 'd2v72u' }],
  ],
  'vector-square': [
    ['path', { d: 'M17.055 4.533a24 24 0 0 0-10.11 0', key: 'krgs9v' }],
    ['path', { d: 'M19.467 17.055a24 24 0 0 0 0-10.11', key: 'uiy2n3' }],
    ['path', { d: 'M4.533 6.945a24 24 0 0 0 0 10.11', key: 'zx4jcm' }],
    ['path', { d: 'M6.945 19.467a24 24 0 0 0 10.11 0', key: '19h5u2' }],
    ['circle', { cx: '19', cy: '19', r: '2', key: '17f5cg' }],
    ['circle', { cx: '19', cy: '5', r: '2', key: 'mhkx31' }],
    ['circle', { cx: '5', cy: '19', r: '2', key: 'v8kfzx' }],
    ['circle', { cx: '5', cy: '5', r: '2', key: '1gwv83' }],
  ],
  vegan: [
    ['path', { d: 'M16 8q6 0 6-6-6 0-6 6', key: 'qsyyc4' }],
    ['path', { d: 'M17.41 3.59a10 10 0 1 0 3 3', key: '41m9h7' }],
    ['path', { d: 'M2 2a26.6 26.6 0 0 1 10 20c.9-6.82 1.5-9.5 4-14', key: 'qiv7li' }],
  ],
  'venetian-mask': [
    ['path', { d: 'M18 11c-1.5 0-2.5.5-3 2', key: '1fod00' }],
    [
      'path',
      {
        d: 'M4 6a2 2 0 0 0-2 2v4a5 5 0 0 0 5 5 8 8 0 0 1 5 2 8 8 0 0 1 5-2 5 5 0 0 0 5-5V8a2 2 0 0 0-2-2h-3a8 8 0 0 0-5 2 8 8 0 0 0-5-2z',
        key: 'd70hit',
      },
    ],
    ['path', { d: 'M6 11c1.5 0 2.5.5 3 2', key: '136fht' }],
  ],
  'venus-and-mars': [
    ['path', { d: 'M10 20h4', key: 'ni2waw' }],
    ['path', { d: 'M12 16v6', key: 'c8a4gj' }],
    ['path', { d: 'M17 2h4v4', key: 'vhe59' }],
    ['path', { d: 'm21 2-5.46 5.46', key: '19kypf' }],
    ['circle', { cx: '12', cy: '11', r: '5', key: '16gxyc' }],
  ],
  venus: [
    ['path', { d: 'M12 15v7', key: 't2xh3l' }],
    ['path', { d: 'M9 19h6', key: '456am0' }],
    ['circle', { cx: '12', cy: '9', r: '6', key: '1nw4tq' }],
  ],
  'vibrate-off': [
    ['path', { d: 'M10.657 5H14a2 2 0 0 1 2 2v3.343', key: 'r5wkyj' }],
    ['path', { d: 'M16 16v1a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2V8', key: '1fvr9w' }],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
    ['path', { d: 'm2 8 2 2-2 2 2 2-2 2', key: 'sv1b1' }],
    ['path', { d: 'm22 8-2 2 2 2-2 2 2 2', key: '101i4y' }],
  ],
  vibrate: [
    ['path', { d: 'm2 8 2 2-2 2 2 2-2 2', key: 'sv1b1' }],
    ['path', { d: 'm22 8-2 2 2 2-2 2 2 2', key: '101i4y' }],
    ['rect', { x: '8', y: '5', width: '8', height: '14', rx: '2', key: 'nafn43' }],
  ],
  'video-off': [
    ['path', { d: 'M10.66 6H14a2 2 0 0 1 2 2v2.5l5.248-3.062A.5.5 0 0 1 22 7.87v8.196', key: 'w8jjjt' }],
    ['path', { d: 'M16 16a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h2', key: '1xawa7' }],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
  ],
  video: [
    ['path', { d: 'm16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5', key: 'ftymec' }],
    ['rect', { x: '2', y: '6', width: '14', height: '12', rx: '2', key: '158x01' }],
  ],
  videotape: [
    ['rect', { width: '20', height: '16', x: '2', y: '4', rx: '2', key: '18n3k1' }],
    ['path', { d: 'M2 8h20', key: 'd11cs7' }],
    ['circle', { cx: '8', cy: '14', r: '2', key: '1k2qr5' }],
    ['path', { d: 'M8 12h8', key: '1wcyev' }],
    ['circle', { cx: '16', cy: '14', r: '2', key: '14k7lr' }],
  ],
  view: [
    ['path', { d: 'M21 17v2a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-2', key: 'mrq65r' }],
    ['path', { d: 'M21 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v2', key: 'be3xqs' }],
    ['circle', { cx: '12', cy: '12', r: '1', key: '41hilf' }],
    [
      'path',
      {
        d: 'M18.944 12.33a1 1 0 0 0 0-.66 7.5 7.5 0 0 0-13.888 0 1 1 0 0 0 0 .66 7.5 7.5 0 0 0 13.888 0',
        key: '11ak4c',
      },
    ],
  ],
  'virus-off': [
    ['path', { d: 'M10.01 10h.01', key: '1a2j31' }],
    ['path', { d: 'M12 14.991h.01', key: 'csw8q1' }],
    ['path', { d: 'M12 22v-3', key: 'kmzjlo' }],
    ['path', { d: 'M12 2v3', key: 'qbqxhf' }],
    ['path', { d: 'M13 22h-2', key: '191ugt' }],
    ['path', { d: 'M13 2h-2', key: 'mj6ths' }],
    ['path', { d: 'm16.5 19.794-1-1.733', key: '165y8t' }],
    ['path', { d: 'm16.5 4.205-1 1.732', key: '1v0drn' }],
    ['path', { d: 'M18.891 13.235a7 7 0 0 0-8.126-8.126', key: 'm0uoo9' }],
    ['path', { d: 'm19.794 7.5-1.732 1', key: '1f81wk' }],
    ['path', { d: 'M2 12h3', key: '1wrr53' }],
    ['path', { d: 'M2 13v-2', key: 'v9793i' }],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
    ['path', { d: 'M22 12h-3', key: 'silwxu' }],
    ['path', { d: 'M22 13v-2', key: '1nj1a6' }],
    ['path', { d: 'm4.206 16.5 1.732-1', key: '1b8gjo' }],
    ['path', { d: 'm4.206 7.5 1.732 1', key: 'paipwt' }],
    ['path', { d: 'M7.05 7.05a7 7 0 0 0 9.9 9.9', key: 'rc5l2e' }],
    ['path', { d: 'm7.5 19.794 1-1.733', key: '199mim' }],
    ['path', { d: 'M9 12h.01', key: '157uk2' }],
  ],
  virus: [
    ['path', { d: 'M12 14.991h.01', key: 'csw8q1' }],
    ['path', { d: 'M12 22v-3', key: 'kmzjlo' }],
    ['path', { d: 'M12 2v3', key: 'qbqxhf' }],
    ['path', { d: 'M13 22h-2', key: '191ugt' }],
    ['path', { d: 'M13 2h-2', key: 'mj6ths' }],
    ['path', { d: 'M13.99 10H14', key: 'djkarb' }],
    ['path', { d: 'm16.5 19.794-1-1.733', key: '165y8t' }],
    ['path', { d: 'm16.5 4.205-1 1.732', key: '1v0drn' }],
    ['path', { d: 'm19.794 16.5-1.732-1', key: '2ukevj' }],
    ['path', { d: 'm19.794 7.5-1.732 1', key: '1f81wk' }],
    ['path', { d: 'M2 12h3', key: '1wrr53' }],
    ['path', { d: 'M2 13v-2', key: 'v9793i' }],
    ['path', { d: 'M22 12h-3', key: 'silwxu' }],
    ['path', { d: 'M22 13v-2', key: '1nj1a6' }],
    ['path', { d: 'm4.206 16.5 1.732-1', key: '1b8gjo' }],
    ['path', { d: 'm4.206 7.5 1.732 1', key: 'paipwt' }],
    ['path', { d: 'm7.5 19.794 1-1.733', key: '199mim' }],
    ['path', { d: 'm7.5 4.205 1 1.732', key: '1dzlgs' }],
    ['path', { d: 'M9 12h.01', key: '157uk2' }],
    ['circle', { cx: '12', cy: '12', r: '7', key: 'fim9np' }],
  ],
  voicemail: [
    ['circle', { cx: '6', cy: '12', r: '4', key: '1ehtga' }],
    ['circle', { cx: '18', cy: '12', r: '4', key: '4vafl8' }],
    ['line', { x1: '6', x2: '18', y1: '16', y2: '16', key: 'pmt8us' }],
  ],
  volleyball: [
    ['path', { d: 'M11 7a16 16 20 0 1 10.98 4.362', key: '1mmfx7' }],
    ['path', { d: 'M12 12a13 13 0 0 1-8.66 5', key: '14sm5y' }],
    ['path', { d: 'M16.83 13.634a16 16 0 0 1-9.267 7.328', key: 'j0eyj5' }],
    ['path', { d: 'M20.66 17A13 13 0 0 0 12 12a13 13 0 0 1 0-10', key: 'qaetsw' }],
    ['path', { d: 'M8.17 15.366a16 16 0 0 1-1.713-11.69', key: '17ewdd' }],
    ['circle', { cx: '12', cy: '12', r: '10', key: '1mglay' }],
  ],
  'volume-1': [
    [
      'path',
      {
        d: 'M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z',
        key: 'uqj9uw',
      },
    ],
    ['path', { d: 'M16 9a5 5 0 0 1 0 6', key: '1q6k2b' }],
  ],
  'volume-2': [
    [
      'path',
      {
        d: 'M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z',
        key: 'uqj9uw',
      },
    ],
    ['path', { d: 'M16 9a5 5 0 0 1 0 6', key: '1q6k2b' }],
    ['path', { d: 'M19.364 18.364a9 9 0 0 0 0-12.728', key: 'ijwkga' }],
  ],
  'volume-off': [
    ['path', { d: 'M16 9a5 5 0 0 1 .95 2.293', key: '1fgyg8' }],
    ['path', { d: 'M19.364 5.636a9 9 0 0 1 1.889 9.96', key: 'l3zxae' }],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
    [
      'path',
      {
        d: 'm7 7-.587.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298V11',
        key: '1gbwow',
      },
    ],
    ['path', { d: 'M9.828 4.172A.686.686 0 0 1 11 4.657v.686', key: 's2je0y' }],
  ],
  'volume-x': [
    [
      'path',
      {
        d: 'M11 4.702a.7.7 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.7.7 0 0 0 11 19.298z',
        key: '1p7khw',
      },
    ],
    ['path', { d: 'm16.5 14.5 5-5', key: 'cul3yw' }],
    ['path', { d: 'm16.5 9.5 5 5', key: '1akey5' }],
  ],
  volume: [
    [
      'path',
      {
        d: 'M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z',
        key: 'uqj9uw',
      },
    ],
  ],
  vote: [
    ['path', { d: 'm9 12 2 2 4-4', key: 'dzmm74' }],
    ['path', { d: 'M5 7c0-1.1.9-2 2-2h10a2 2 0 0 1 2 2v12H5z', key: '1fhqo7' }],
    ['path', { d: 'M22 19H2', key: 'nuriw5' }],
  ],
  'wallet-cards': [
    ['path', { d: 'M3 11h3.75a2 2 0 0 1 1.6.8l.45.6a4 4 0 0 0 6.4 0l.45-.6a2 2 0 0 1 1.6-.8H21', key: '1vwh6y' }],
    ['path', { d: 'M3 7h18', key: '1uiuf2' }],
    ['rect', { x: '3', y: '3', width: '18', height: '18', rx: '2', key: 'h1oib' }],
  ],
  'wallet-minimal': [
    ['path', { d: 'M17 14h.01', key: '7oqj8z' }],
    ['path', { d: 'M7 7h12a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14', key: 'u1rqew' }],
  ],
  wallet: [
    [
      'path',
      {
        d: 'M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1',
        key: '18etb6',
      },
    ],
    ['path', { d: 'M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4', key: 'xoc0q4' }],
  ],
  wallpaper: [
    ['path', { d: 'M12 17v4', key: '1riwvh' }],
    ['path', { d: 'M8 21h8', key: '1ev6f3' }],
    ['path', { d: 'm9 17 6.1-6.1a2 2 0 0 1 2.81.01L22 15', key: '1sl52q' }],
    ['circle', { cx: '8', cy: '9', r: '2', key: 'gjzl9d' }],
    ['rect', { x: '2', y: '3', width: '20', height: '14', rx: '2', key: 'x3v2xh' }],
  ],
  'wand-sparkles': [
    [
      'path',
      {
        d: 'm21.64 3.64-1.28-1.28a1.21 1.21 0 0 0-1.72 0L2.36 18.64a1.21 1.21 0 0 0 0 1.72l1.28 1.28a1.2 1.2 0 0 0 1.72 0L21.64 5.36a1.2 1.2 0 0 0 0-1.72',
        key: 'ul74o6',
      },
    ],
    ['path', { d: 'm14 7 3 3', key: '1r5n42' }],
    ['path', { d: 'M5 6v4', key: 'ilb8ba' }],
    ['path', { d: 'M19 14v4', key: 'blhpug' }],
    ['path', { d: 'M10 2v2', key: '7u0qdc' }],
    ['path', { d: 'M7 8H3', key: 'zfb6yr' }],
    ['path', { d: 'M21 16h-4', key: '1cnmox' }],
    ['path', { d: 'M11 3H9', key: '1obp7u' }],
  ],
  wand: [
    ['path', { d: 'M15 4V2', key: 'z1p9b7' }],
    ['path', { d: 'M15 16v-2', key: 'px0unx' }],
    ['path', { d: 'M8 9h2', key: '1g203m' }],
    ['path', { d: 'M20 9h2', key: '19tzq7' }],
    ['path', { d: 'M17.8 11.8 19 13', key: 'yihg8r' }],
    ['path', { d: 'M15 9h.01', key: 'x1ddxp' }],
    ['path', { d: 'M17.8 6.2 19 5', key: 'fd4us0' }],
    ['path', { d: 'm3 21 9-9', key: '1jfql5' }],
    ['path', { d: 'M12.2 6.2 11 5', key: 'i3da3b' }],
  ],
  'warehouse-waves': [
    [
      'path',
      { d: 'M2 11V8a2 2 0 0 1 1.132-1.803l7.95-3.974a2 2 0 0 1 1.837 0l7.948 3.974A2 2 0 0 1 22 8v3', key: '12f5pq' },
    ],
    ['path', { d: 'M6 11v-1a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1', key: '14h9at' }],
    ['path', { d: 'M2 16q2.5 2 5 0t5 0 5 0 5 0', key: '145yc1' }],
    ['path', { d: 'M2 21q2.5 2 5 0t5 0 5 0 5 0', key: '1yoh3x' }],
  ],
  warehouse: [
    ['path', { d: 'M18 21V10a1 1 0 0 0-1-1H7a1 1 0 0 0-1 1v11', key: 'pb2vm6' }],
    [
      'path',
      {
        d: 'M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 1.132-1.803l7.95-3.974a2 2 0 0 1 1.837 0l7.948 3.974A2 2 0 0 1 22 8z',
        key: 'doq5xv',
      },
    ],
    ['path', { d: 'M6 13h12', key: 'yf64js' }],
    ['path', { d: 'M6 17h12', key: '1jwigz' }],
  ],
  'washing-machine': [
    ['path', { d: 'M3 6h3', key: '155dbl' }],
    ['path', { d: 'M17 6h.01', key: 'e2y6kg' }],
    ['rect', { width: '18', height: '20', x: '3', y: '2', rx: '2', key: 'od3kk9' }],
    ['circle', { cx: '12', cy: '13', r: '5', key: 'nlbqau' }],
    ['path', { d: 'M12 18a2.5 2.5 0 0 0 0-5 2.5 2.5 0 0 1 0-5', key: '17lach' }],
  ],
  watch: [
    ['path', { d: 'M12 10v2.2l1.6 1', key: 'n3r21l' }],
    ['path', { d: 'm16.13 7.66-.81-4.05a2 2 0 0 0-2-1.61h-2.68a2 2 0 0 0-2 1.61l-.78 4.05', key: '18k57s' }],
    ['path', { d: 'm7.88 16.36.8 4a2 2 0 0 0 2 1.61h2.72a2 2 0 0 0 2-1.61l.81-4.05', key: '16ny36' }],
    ['circle', { cx: '12', cy: '12', r: '6', key: '1vlfrh' }],
  ],
  'waves-arrow-down': [
    ['path', { d: 'M12 3v6l3-3', key: 'jryobq' }],
    [
      'path',
      { d: 'M2 14c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1', key: '13rv4e' },
    ],
    [
      'path',
      { d: 'M2 20c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1', key: '17ivm9' },
    ],
    ['path', { d: 'm9 6 3 3', key: '48papk' }],
  ],
  'waves-arrow-up': [
    ['path', { d: 'M12 3v6', key: '1holv5' }],
    [
      'path',
      { d: 'M2 14c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1', key: '13rv4e' },
    ],
    [
      'path',
      { d: 'M2 20c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1', key: '17ivm9' },
    ],
    ['path', { d: 'm9 6 3-3 3 3', key: '1t5rr5' }],
  ],
  'waves-horizontal': [
    ['path', { d: 'M2 12q2.5 2 5 0t5 0 5 0 5 0', key: '8ddzzs' }],
    ['path', { d: 'M2 19q2.5 2 5 0t5 0 5 0 5 0', key: '1wj4st' }],
    ['path', { d: 'M2 5q2.5 2 5 0t5 0 5 0 5 0', key: '69x50u' }],
  ],
  'waves-ladder': [
    ['path', { d: 'M19 5a2 2 0 0 0-2 2v11', key: 's41o68' }],
    [
      'path',
      { d: 'M2 18c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1', key: 'rd2r6e' },
    ],
    ['path', { d: 'M7 13h10', key: '1rwob1' }],
    ['path', { d: 'M7 9h10', key: '12czzb' }],
    ['path', { d: 'M9 5a2 2 0 0 0-2 2v11', key: 'x0q4gh' }],
  ],
  'waves-vertical': [
    ['path', { d: 'M12 2q2 2.5 0 5t0 5 0 5 0 5', key: '13jdbg' }],
    ['path', { d: 'M19 2q2 2.5 0 5t0 5 0 5 0 5', key: '1ozhzu' }],
    ['path', { d: 'M5 2q2 2.5 0 5t0 5 0 5 0 5', key: '1bi6v5' }],
  ],
  waypoints: [
    ['path', { d: 'm10.586 5.414-5.172 5.172', key: '4mc350' }],
    ['path', { d: 'm18.586 13.414-5.172 5.172', key: '8c96vv' }],
    ['path', { d: 'M6 12h12', key: '8npq4p' }],
    ['circle', { cx: '12', cy: '20', r: '2', key: '144qzu' }],
    ['circle', { cx: '12', cy: '4', r: '2', key: 'muu5ef' }],
    ['circle', { cx: '20', cy: '12', r: '2', key: '1xzzfp' }],
    ['circle', { cx: '4', cy: '12', r: '2', key: '1hvhnz' }],
  ],
  'webcam-off': [
    ['path', { d: 'M12 22v-4', key: '1utk9m' }],
    ['path', { d: 'M12.754 7.096a3 3 0 0 1 2.15 2.15', key: '1v0qsm' }],
    ['path', { d: 'M12.863 12.873a3 3 0 0 1-3.736-3.735', key: '13aqxl' }],
    ['path', { d: 'M16.566 16.57A8 8 0 0 1 5.43 5.433', key: '1hliph' }],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
    ['path', { d: 'M7 22h10', key: '10w4w3' }],
    ['path', { d: 'M8.478 2.817a8 8 0 0 1 10.705 10.705', key: 'r097k8' }],
  ],
  webcam: [
    ['circle', { cx: '12', cy: '10', r: '8', key: '1gshiw' }],
    ['circle', { cx: '12', cy: '10', r: '3', key: 'ilqhr7' }],
    ['path', { d: 'M7 22h10', key: '10w4w3' }],
    ['path', { d: 'M12 22v-4', key: '1utk9m' }],
  ],
  'webhook-off': [
    ['path', { d: 'M17 17h-5c-1.09-.02-1.94.92-2.5 1.9A3 3 0 1 1 2.57 15', key: '1tvl6x' }],
    ['path', { d: 'M9 3.4a4 4 0 0 1 6.52.66', key: 'q04jfq' }],
    ['path', { d: 'm6 17 3.1-5.8a2.5 2.5 0 0 0 .057-2.05', key: 'azowf0' }],
    ['path', { d: 'M20.3 20.3a4 4 0 0 1-2.3.7', key: '5joiws' }],
    ['path', { d: 'M18.6 13a4 4 0 0 1 3.357 3.414', key: 'cangb8' }],
    ['path', { d: 'm12 6 .6 1', key: 'tpjl1n' }],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
  ],
  webhook: [
    ['path', { d: 'M18 16.98h-5.99c-1.1 0-1.95.94-2.48 1.9A4 4 0 0 1 2 17c.01-.7.2-1.4.57-2', key: 'q3hayz' }],
    ['path', { d: 'm6 17 3.13-5.78c.53-.97.1-2.18-.5-3.1a4 4 0 1 1 6.89-4.06', key: '1go1hn' }],
    ['path', { d: 'm12 6 3.13 5.73C15.66 12.7 16.9 13 18 13a4 4 0 0 1 0 8', key: 'qlwsc0' }],
  ],
  'weight-tilde': [
    [
      'path',
      {
        d: 'M6.5 8a2 2 0 0 0-1.906 1.46L2.1 18.5A2 2 0 0 0 4 21h16a2 2 0 0 0 1.925-2.54L19.4 9.5A2 2 0 0 0 17.48 8z',
        key: '1wl739',
      },
    ],
    ['path', { d: 'M7.999 15a2.5 2.5 0 0 1 4 0 2.5 2.5 0 0 0 4 0', key: '1egezo' }],
    ['circle', { cx: '12', cy: '5', r: '3', key: 'rqqgnr' }],
  ],
  weight: [
    ['circle', { cx: '12', cy: '5', r: '3', key: 'rqqgnr' }],
    [
      'path',
      {
        d: 'M6.5 8a2 2 0 0 0-1.905 1.46L2.1 18.5A2 2 0 0 0 4 21h16a2 2 0 0 0 1.925-2.54L19.4 9.5A2 2 0 0 0 17.48 8Z',
        key: '56o5sh',
      },
    ],
  ],
  'wheat-off': [
    ['path', { d: 'm2 22 10-10', key: '28ilpk' }],
    ['path', { d: 'm16 8-1.17 1.17', key: '1qqm82' }],
    [
      'path',
      { d: 'M3.47 12.53 5 11l1.53 1.53a3.5 3.5 0 0 1 0 4.94L5 19l-1.53-1.53a3.5 3.5 0 0 1 0-4.94', key: '68jsdn' },
    ],
    ['path', { d: 'm8 8-.53.53a3.5 3.5 0 0 0 0 4.94L9 15l1.53-1.53c.55-.55.88-1.25.98-1.97', key: '4wz8re' }],
    ['path', { d: 'M10.91 5.26c.15-.26.34-.51.56-.73L13 3l1.53 1.53a3.5 3.5 0 0 1 .28 4.62', key: 'rves66' }],
    ['path', { d: 'M20 2h2v2a4 4 0 0 1-4 4h-2V6a4 4 0 0 1 4-4', key: 'd0b4mm' }],
    [
      'path',
      { d: 'M11.47 17.47 13 19l-1.53 1.53a3.5 3.5 0 0 1-4.94 0L5 19l1.53-1.53a3.5 3.5 0 0 1 4.94 0', key: '7mcxs7' },
    ],
    ['path', { d: 'm16 16-.53.53a3.5 3.5 0 0 1-4.94 0L9 15l1.53-1.53a3.5 3.5 0 0 1 1.97-.98', key: '4845o3' }],
    ['path', { d: 'M18.74 13.09c.26-.15.51-.34.73-.56L21 11l-1.53-1.53a3.5 3.5 0 0 0-4.62-.28', key: '1tw520' }],
    ['line', { x1: '2', x2: '22', y1: '2', y2: '22', key: 'a6p6uj' }],
  ],
  wheat: [
    ['path', { d: 'M2 22 16 8', key: '60hf96' }],
    [
      'path',
      { d: 'M3.47 12.53 5 11l1.53 1.53a3.5 3.5 0 0 1 0 4.94L5 19l-1.53-1.53a3.5 3.5 0 0 1 0-4.94', key: '68jsdn' },
    ],
    [
      'path',
      { d: 'M7.47 8.53 9 7l1.53 1.53a3.5 3.5 0 0 1 0 4.94L9 15l-1.53-1.53a3.5 3.5 0 0 1 0-4.94', key: '8scqfj' },
    ],
    [
      'path',
      { d: 'M11.47 4.53 13 3l1.53 1.53a3.5 3.5 0 0 1 0 4.94L13 11l-1.53-1.53a3.5 3.5 0 0 1 0-4.94', key: '1ewzcp' },
    ],
    ['path', { d: 'M20 2h2v2a4 4 0 0 1-4 4h-2V6a4 4 0 0 1 4-4', key: 'd0b4mm' }],
    [
      'path',
      { d: 'M11.47 17.47 13 19l-1.53 1.53a3.5 3.5 0 0 1-4.94 0L5 19l1.53-1.53a3.5 3.5 0 0 1 4.94 0', key: '7mcxs7' },
    ],
    [
      'path',
      { d: 'M15.47 13.47 17 15l-1.53 1.53a3.5 3.5 0 0 1-4.94 0L9 15l1.53-1.53a3.5 3.5 0 0 1 4.94 0', key: '1persp' },
    ],
    [
      'path',
      { d: 'M19.47 9.47 21 11l-1.53 1.53a3.5 3.5 0 0 1-4.94 0L13 11l1.53-1.53a3.5 3.5 0 0 1 4.94 0', key: '1rk2fy' },
    ],
  ],
  whistle: [
    ['path', { d: 'M10 6v4', key: '1sdd75' }],
    ['path', { d: 'M21 6a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1h-5.675A7 7 0 1 1 9 6z', key: 'kuzxl1' }],
  ],
  'whole-word': [
    ['circle', { cx: '7', cy: '12', r: '3', key: '12clwm' }],
    ['path', { d: 'M10 9v6', key: '17i7lo' }],
    ['circle', { cx: '17', cy: '12', r: '3', key: 'gl7c2s' }],
    ['path', { d: 'M14 7v8', key: 'dl84cr' }],
    ['path', { d: 'M22 17v1c0 .5-.5 1-1 1H3c-.5 0-1-.5-1-1v-1', key: 'lt2kga' }],
  ],
  'wifi-cog': [
    ['path', { d: 'm14.305 19.53.923-.382', key: '3m78fa' }],
    ['path', { d: 'm15.228 16.852-.923-.383', key: 'npixar' }],
    ['path', { d: 'm16.852 15.228-.383-.923', key: '5xggr7' }],
    ['path', { d: 'm16.852 20.772-.383.924', key: 'dpfhf9' }],
    ['path', { d: 'm19.148 15.228.383-.923', key: '1reyyz' }],
    ['path', { d: 'm19.53 21.696-.382-.924', key: '1goivc' }],
    ['path', { d: 'M2 8.82a15 15 0 0 1 20 0', key: 'dnpr2z' }],
    ['path', { d: 'm20.772 16.852.924-.383', key: 'htqkph' }],
    ['path', { d: 'm20.772 19.148.924.383', key: '9w9pjp' }],
    ['path', { d: 'M5 12.859a10 10 0 0 1 10.18-2.342', key: '1wpc2y' }],
    ['path', { d: 'M8.5 16.429a5 5 0 0 1 1.998-1.2', key: '1t3xmo' }],
    ['circle', { cx: '18', cy: '18', r: '3', key: '1xkwt0' }],
  ],
  'wifi-high': [
    ['path', { d: 'M12 20h.01', key: 'zekei9' }],
    ['path', { d: 'M5 12.859a10 10 0 0 1 14 0', key: '1x1e6c' }],
    ['path', { d: 'M8.5 16.429a5 5 0 0 1 7 0', key: '1bycff' }],
  ],
  'wifi-lock': [
    ['path', { d: 'M2 8.82a15 15 0 0 1 20 0', key: 'dnpr2z' }],
    ['path', { d: 'M20 16v-2a2 2 0 0 0-4 0v2', key: '1ubeg1' }],
    ['path', { d: 'M5 12.859a10 10 0 0 1 8.436-2.756', key: 'z2fpyh' }],
    ['path', { d: 'M8.5 16.429a5 5 0 0 1 1.794-1.13', key: '1rkl99' }],
    ['rect', { x: '14', y: '16', width: '8', height: '5', rx: '1', key: '1rp9x2' }],
  ],
  'wifi-low': [
    ['path', { d: 'M12 20h.01', key: 'zekei9' }],
    ['path', { d: 'M8.5 16.429a5 5 0 0 1 7 0', key: '1bycff' }],
  ],
  'wifi-off': [
    ['path', { d: 'M12 20h.01', key: 'zekei9' }],
    ['path', { d: 'M8.5 16.429a5 5 0 0 1 7 0', key: '1bycff' }],
    ['path', { d: 'M5 12.859a10 10 0 0 1 5.17-2.69', key: '1dl1wf' }],
    ['path', { d: 'M19 12.859a10 10 0 0 0-2.007-1.523', key: '4k23kn' }],
    ['path', { d: 'M2 8.82a15 15 0 0 1 4.177-2.643', key: '1grhjp' }],
    ['path', { d: 'M22 8.82a15 15 0 0 0-11.288-3.764', key: 'z3jwby' }],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
  ],
  'wifi-pen': [
    ['path', { d: 'M2 8.82a15 15 0 0 1 20 0', key: 'dnpr2z' }],
    [
      'path',
      {
        d: 'M21.378 16.626a1 1 0 0 0-3.004-3.004l-4.01 4.012a2 2 0 0 0-.506.854l-.837 2.87a.5.5 0 0 0 .62.62l2.87-.837a2 2 0 0 0 .854-.506z',
        key: '1817ys',
      },
    ],
    ['path', { d: 'M5 12.859a10 10 0 0 1 10.5-2.222', key: 'rpb7oy' }],
    ['path', { d: 'M8.5 16.429a5 5 0 0 1 3-1.406', key: 'r8bmzl' }],
  ],
  'wifi-sync': [
    ['path', { d: 'M11.965 10.105v4L13.5 12.5a5 5 0 0 1 8 1.5', key: '1immaq' }],
    ['path', { d: 'M11.965 14.105h4', key: 'uejny8' }],
    ['path', { d: 'M17.965 18.105h4L20.43 19.71a5 5 0 0 1-8-1.5', key: '1i3a7e' }],
    ['path', { d: 'M2 8.82a15 15 0 0 1 20 0', key: 'dnpr2z' }],
    ['path', { d: 'M21.965 22.105v-4', key: '1ku6vx' }],
    ['path', { d: 'M5 12.86a10 10 0 0 1 3-2.032', key: 'pemdtu' }],
    ['path', { d: 'M8.5 16.429h.01', key: '2bm739' }],
  ],
  'wifi-zero': [['path', { d: 'M12 20h.01', key: 'zekei9' }]],
  wifi: [
    ['path', { d: 'M12 20h.01', key: 'zekei9' }],
    ['path', { d: 'M2 8.82a15 15 0 0 1 20 0', key: 'dnpr2z' }],
    ['path', { d: 'M5 12.859a10 10 0 0 1 14 0', key: '1x1e6c' }],
    ['path', { d: 'M8.5 16.429a5 5 0 0 1 7 0', key: '1bycff' }],
  ],
  'wind-arrow-down': [
    ['path', { d: 'M11 3v6', key: 'm6p5dw' }],
    ['path', { d: 'M12.8 20.6A2 2 0 1 0 14 17H2', key: '179hag' }],
    ['path', { d: 'M17.5 9a2.5 2.5 0 1 1 2 4H2', key: '1lvq2x' }],
    ['path', { d: 'm8 6 3 3 3-3', key: '1xsemd' }],
  ],
  'wind-arrow-up': [
    ['path', { d: 'M11 3v6', key: 'm6p5dw' }],
    ['path', { d: 'M12.8 20.6A2 2 0 1 0 14 17H2', key: '179hag' }],
    ['path', { d: 'M17.5 9a2.5 2.5 0 1 1 2 4H2', key: '1lvq2x' }],
    ['path', { d: 'm8 6 3-3 3 3', key: '11jw1g' }],
  ],
  wind: [
    ['path', { d: 'M12.8 19.6A2 2 0 1 0 14 16H2', key: '148xed' }],
    ['path', { d: 'M17.5 8a2.5 2.5 0 1 1 2 4H2', key: '1u4tom' }],
    ['path', { d: 'M9.8 4.4A2 2 0 1 1 11 8H2', key: '75valh' }],
  ],
  'wine-off': [
    ['path', { d: 'M8 22h8', key: 'rmew8v' }],
    ['path', { d: 'M7 10h3m7 0h-1.343', key: 'v48bem' }],
    ['path', { d: 'M12 15v7', key: 't2xh3l' }],
    [
      'path',
      {
        d: 'M7.307 7.307A12.3 12.3 0 0 0 7 10a5 5 0 0 0 7.391 4.391M8.638 2.981Q8.807 2.511 9 2h6c1.5 4 2 6 2 8q-.001.613-.145 1.198',
        key: 'm9pnwa',
      },
    ],
    ['line', { x1: '2', x2: '22', y1: '2', y2: '22', key: 'a6p6uj' }],
  ],
  wine: [
    ['path', { d: 'M8 22h8', key: 'rmew8v' }],
    ['path', { d: 'M7 10h10', key: '1101jm' }],
    ['path', { d: 'M12 15v7', key: 't2xh3l' }],
    ['path', { d: 'M12 15a5 5 0 0 0 5-5c0-2-.5-4-2-8H9c-1.5 4-2 6-2 8a5 5 0 0 0 5 5', key: 'yyk1i3' }],
  ],
  workflow: [
    ['rect', { width: '8', height: '8', x: '3', y: '3', rx: '2', key: 'by2w9f' }],
    ['path', { d: 'M7 11v4a2 2 0 0 0 2 2h4', key: 'xkn7yn' }],
    ['rect', { width: '8', height: '8', x: '13', y: '13', rx: '2', key: '1cgmvn' }],
  ],
  worm: [
    ['path', { d: 'm19 12-1.5 3', key: '9bcu4o' }],
    ['path', { d: 'M19.63 18.81 22 20', key: '121v98' }],
    [
      'path',
      {
        d: 'M6.47 8.23a1.68 1.68 0 0 1 2.44 1.93l-.64 2.08a6.76 6.76 0 0 0 10.16 7.67l.42-.27a1 1 0 1 0-2.73-4.21l-.42.27a1.76 1.76 0 0 1-2.63-1.99l.64-2.08A6.66 6.66 0 0 0 3.94 3.9l-.7.4a1 1 0 1 0 2.55 4.34z',
        key: '1tij6q',
      },
    ],
  ],
  'wrench-off': [
    [
      'path',
      {
        d: 'M10.747 5.093a6 6 0 0 1 6.841-2.882c.438.12.54.662.219.984L14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.106-3.105c.32-.322.863-.22.983.218a6 6 0 0 1-2.882 6.842',
        key: 'sded7h',
      },
    ],
    ['path', { d: 'm13.5 13.5-7.88 7.88a1 1 0 0 1-2.999-3l7.88-7.88', key: '66etnh' }],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
  ],
  wrench: [
    [
      'path',
      {
        d: 'M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.106-3.105c.32-.322.863-.22.983.218a6 6 0 0 1-8.259 7.057l-7.91 7.91a1 1 0 0 1-2.999-3l7.91-7.91a6 6 0 0 1 7.057-8.259c.438.12.54.662.219.984z',
        key: '1ngwbx',
      },
    ],
  ],
  'x-line-top': [
    ['path', { d: 'M18 4H6', key: '1hsngl' }],
    ['path', { d: 'M18 8 6 20', key: 'xspwia' }],
    ['path', { d: 'm6 8 12 12', key: 'qb1veh' }],
  ],
  x: [
    ['path', { d: 'M18 6 6 18', key: '1bl5f8' }],
    ['path', { d: 'm6 6 12 12', key: 'd8bk6v' }],
  ],
  'zap-off': [
    ['path', { d: 'M10.768 5.111 13.44 2.44a1.5 1.5 0 0 1 2.474 1.561l-1.633 4.625', key: '10b9hf' }],
    ['path', { d: 'm18.889 13.232.672-.672A1.5 1.5 0 0 0 18.5 10h-2.844', key: '503ovs' }],
    ['path', { d: 'm2 2 20 20', key: '1ooewy' }],
    [
      'path',
      {
        d: 'm7.94 7.94-3.5 3.499A1.5 1.5 0 0 0 5.5 14h4.002a.5.5 0 0 1 .471.666L8.086 20a1.5 1.5 0 0 0 2.475 1.56l5.5-5.5',
        key: '1x7gkn',
      },
    ],
  ],
  zap: [
    [
      'path',
      {
        d: 'M15.914 4a1.5 1.5 0 0 0-2.474-1.561l-9 9A1.5 1.5 0 0 0 5.5 14h4.002a.5.5 0 0 1 .471.666L8.086 20a1.5 1.5 0 0 0 2.475 1.56l9-9A1.5 1.5 0 0 0 18.5 10h-3.997a.5.5 0 0 1-.472-.667z',
        key: '1ozidm',
      },
    ],
  ],
  'zodiac-aquarius': [
    [
      'path',
      {
        d: 'm2 10 2.456-3.684a.7.7 0 0 1 1.106-.013l2.39 3.413a.7.7 0 0 0 1.096-.001l2.402-3.432a.7.7 0 0 1 1.098 0l2.402 3.432a.7.7 0 0 0 1.098 0l2.389-3.413a.7.7 0 0 1 1.106.013L22 10',
        key: '1o8iok',
      },
    ],
    [
      'path',
      {
        d: 'm2 18.002 2.456-3.684a.7.7 0 0 1 1.106-.013l2.39 3.413a.7.7 0 0 0 1.097 0l2.402-3.432a.7.7 0 0 1 1.098 0l2.402 3.432a.7.7 0 0 0 1.098 0l2.389-3.413a.7.7 0 0 1 1.106.013L22 18.002',
        key: '112qy7',
      },
    ],
  ],
  'zodiac-aries': [
    ['path', { d: 'M12 7.5a4.5 4.5 0 1 1 5 4.5', key: 'k987hv' }],
    ['path', { d: 'M7 12a4.5 4.5 0 1 1 5-4.5V21', key: 'mjup0w' }],
  ],
  'zodiac-cancer': [
    ['path', { d: 'M21 14.5A9 6.5 0 0 1 5.5 19', key: '1xj2o6' }],
    ['path', { d: 'M3 9.5A9 6.5 0 0 1 18.5 5', key: '1gln3t' }],
    ['circle', { cx: '17.5', cy: '14.5', r: '3.5', key: '1ccu1t' }],
    ['circle', { cx: '6.5', cy: '9.5', r: '3.5', key: 'x5tc2d' }],
  ],
  'zodiac-capricorn': [
    ['path', { d: 'M11 21a3 3 0 0 0 3-3V6.5a1 1 0 0 0-7 0', key: '1kkncs' }],
    ['path', { d: 'M7 19V6a3 3 0 0 0-3-3', key: '5c8d89' }],
    ['circle', { cx: '17', cy: '17', r: '3', key: '18b49y' }],
  ],
  'zodiac-gemini': [
    ['path', { d: 'M16 4.525v14.948', key: 'bgoxo0' }],
    ['path', { d: 'M20 3A17 17 0 0 1 4 3', key: '1djemw' }],
    ['path', { d: 'M4 21a17 17 0 0 1 16 0', key: 'onoyo7' }],
    ['path', { d: 'M8 4.525v14.948', key: 'u5iyof' }],
  ],
  'zodiac-leo': [
    ['path', { d: 'M10 16c0-4-3-4.5-3-8a5 5 0 0 1 10 0c0 3.466-3 6.196-3 10a3 3 0 0 0 6 0', key: '1qj6nb' }],
    ['circle', { cx: '7', cy: '16', r: '3', key: 'yyv3zl' }],
  ],
  'zodiac-libra': [
    [
      'path',
      { d: 'M3 16h6.857c.162-.012.19-.323.038-.38a6 6 0 1 1 4.212 0c-.153.057-.125.368.038.38H21', key: '1novf0' },
    ],
    ['path', { d: 'M3 20h18', key: '1l19wn' }],
  ],
  'zodiac-ophiuchus': [
    ['path', { d: 'M3 10a6.06 6.06 0 0 1 9 0 6.06 6.06 0 0 0 9 0', key: '1556z5' }],
    ['path', { d: 'M6 3v12a6 6 0 0 0 12 0V3', key: '1jnivp' }],
  ],
  'zodiac-pisces': [
    ['path', { d: 'M19 21a15 15 0 0 1 0-18', key: 'br2vug' }],
    ['path', { d: 'M20 12H4', key: '1mtusc' }],
    ['path', { d: 'M5 3a15 15 0 0 1 0 18', key: '1w7hae' }],
  ],
  'zodiac-sagittarius': [
    ['path', { d: 'M15 3h6v6', key: '1q9fwt' }],
    ['path', { d: 'M21 3 3 21', key: '1011np' }],
    ['path', { d: 'm9 9 6 6', key: 'z0biqf' }],
  ],
  'zodiac-scorpio': [
    ['path', { d: 'M10 19V5.5a1 1 0 0 1 5 0V17a2 2 0 0 0 2 2h5l-3-3', key: '1w8g0z' }],
    ['path', { d: 'm22 19-3 3', key: '1ix4wq' }],
    ['path', { d: 'M5 19V5.5a1 1 0 0 1 5 0', key: '1d4oa3' }],
    ['path', { d: 'M5 5.5A2.5 2.5 0 0 0 2.5 3', key: 'gp646f' }],
  ],
  'zodiac-taurus': [
    ['circle', { cx: '12', cy: '15', r: '6', key: 'lhqcmb' }],
    ['path', { d: 'M18 3A6 6 0 0 1 6 3', key: '1p399e' }],
  ],
  'zodiac-virgo': [
    ['path', { d: 'M11 5.5a1 1 0 0 1 5 0V16a5 5 0 0 0 5 5', key: '1szkuh' }],
    ['path', { d: 'M16 11.5a1 1 0 0 1 5 0V16a5 5 0 0 1-5 5', key: 'pyq0k2' }],
    ['path', { d: 'M6 19V6a3 3 0 0 0-3-3', key: '1ykolz' }],
    ['path', { d: 'M6 5.5a1 1 0 0 1 5 0V19', key: 'vncctg' }],
  ],
  'zoom-in': [
    ['circle', { cx: '11', cy: '11', r: '8', key: '4ej97u' }],
    ['line', { x1: '21', x2: '16.65', y1: '21', y2: '16.65', key: '13gj7c' }],
    ['line', { x1: '11', x2: '11', y1: '8', y2: '14', key: '1vmskp' }],
    ['line', { x1: '8', x2: '14', y1: '11', y2: '11', key: 'durymu' }],
  ],
  'zoom-out': [
    ['circle', { cx: '11', cy: '11', r: '8', key: '4ej97u' }],
    ['line', { x1: '21', x2: '16.65', y1: '21', y2: '16.65', key: '13gj7c' }],
    ['line', { x1: '8', x2: '14', y1: '11', y2: '11', key: 'durymu' }],
  ],
};
