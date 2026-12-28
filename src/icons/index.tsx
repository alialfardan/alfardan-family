/**
 * أيقونات الموقع: كلها من هنا (لا تُستعمل أي مكتبة أيقونات أخرى).
 * الأشكال من Phosphor (رخصة MIT) ويولّدها scripts/gen-icons.mjs.
 * الأيقونة ذات الطبقتين تُرسم طبقتها الخلفية بلون --icon-tint حيث يُضبط (src/look.css)، وإلا بلون النص مخففاً.
 */
import React from 'react';
import * as S from './shapes';

export interface IconProps extends Omit<React.SVGProps<SVGSVGElement>, 'ref'> { size?: number | string }
export type AppIcon = React.ForwardRefExoticComponent<IconProps & React.RefAttributes<SVGSVGElement>>;

const icon = (name: string, shape: S.Shape): AppIcon => {
  const C = React.forwardRef<SVGSVGElement, IconProps>(({ size = 24, strokeWidth: _s, fill = 'currentColor', ...p }, ref) => (
    <svg ref={ref} xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 256 256" fill={fill} data-icon={name}
      aria-hidden={p['aria-label'] ? undefined : true} role={p['aria-label'] ? 'img' : undefined} {...p}>
      {shape[1] && <path className="icon-tint" d={shape[1]} opacity="0.2" />}
      <path d={shape[0]} />
    </svg>
  ));
  C.displayName = name;
  return C;
};

export const AlertCircle = /* @__PURE__ */ icon('AlertCircle', S.AlertCircle);
export const AlertTriangle = /* @__PURE__ */ icon('AlertTriangle', S.AlertTriangle);
export const Archive = /* @__PURE__ */ icon('Archive', S.Archive);
export const ArrowDown = /* @__PURE__ */ icon('ArrowDown', S.ArrowDown);
export const ArrowLeft = /* @__PURE__ */ icon('ArrowLeft', S.ArrowLeft);
export const ArrowRight = /* @__PURE__ */ icon('ArrowRight', S.ArrowRight);
export const ArrowRightLeft = /* @__PURE__ */ icon('ArrowRightLeft', S.ArrowRightLeft);
export const ArrowUp = /* @__PURE__ */ icon('ArrowUp', S.ArrowUp);
export const ArrowUpDown = /* @__PURE__ */ icon('ArrowUpDown', S.ArrowUpDown);
export const Award = /* @__PURE__ */ icon('Award', S.Award);
export const Baby = /* @__PURE__ */ icon('Baby', S.Baby);
export const BarChart3 = /* @__PURE__ */ icon('BarChart3', S.BarChart3);
export const Bell = /* @__PURE__ */ icon('Bell', S.Bell);
export const BellRing = /* @__PURE__ */ icon('BellRing', S.BellRing);
export const BookOpen = /* @__PURE__ */ icon('BookOpen', S.BookOpen);
export const Bookmark = /* @__PURE__ */ icon('Bookmark', S.Bookmark);
export const Box = /* @__PURE__ */ icon('Box', S.Box);
export const Calendar = /* @__PURE__ */ icon('Calendar', S.Calendar);
export const CalendarDays = /* @__PURE__ */ icon('CalendarDays', S.CalendarDays);
export const Camera = /* @__PURE__ */ icon('Camera', S.Camera);
export const Check = /* @__PURE__ */ icon('Check', S.Check);
export const CheckCircle2 = /* @__PURE__ */ icon('CheckCircle2', S.CheckCircle2);
export const ChevronDown = /* @__PURE__ */ icon('ChevronDown', S.ChevronDown);
export const ChevronLeft = /* @__PURE__ */ icon('ChevronLeft', S.ChevronLeft);
export const ChevronRight = /* @__PURE__ */ icon('ChevronRight', S.ChevronRight);
export const ChevronUp = /* @__PURE__ */ icon('ChevronUp', S.ChevronUp);
export const CircleDashed = /* @__PURE__ */ icon('CircleDashed', S.CircleDashed);
export const CirclePlay = /* @__PURE__ */ icon('CirclePlay', S.CirclePlay);
export const Clapperboard = /* @__PURE__ */ icon('Clapperboard', S.Clapperboard);
export const ClipboardCheck = /* @__PURE__ */ icon('ClipboardCheck', S.ClipboardCheck);
export const ClipboardList = /* @__PURE__ */ icon('ClipboardList', S.ClipboardList);
export const Clock = /* @__PURE__ */ icon('Clock', S.Clock);
export const CloudUpload = /* @__PURE__ */ icon('CloudUpload', S.CloudUpload);
export const Compass = /* @__PURE__ */ icon('Compass', S.Compass);
export const Copy = /* @__PURE__ */ icon('Copy', S.Copy);
export const Crown = /* @__PURE__ */ icon('Crown', S.Crown);
export const DatabaseZap = /* @__PURE__ */ icon('DatabaseZap', S.DatabaseZap);
export const Download = /* @__PURE__ */ icon('Download', S.Download);
export const Edit2 = /* @__PURE__ */ icon('Edit2', S.Edit2);
export const Edit3 = /* @__PURE__ */ icon('Edit3', S.Edit3);
export const ExternalLink = /* @__PURE__ */ icon('ExternalLink', S.ExternalLink);
export const Eye = /* @__PURE__ */ icon('Eye', S.Eye);
export const EyeOff = /* @__PURE__ */ icon('EyeOff', S.EyeOff);
export const FileDown = /* @__PURE__ */ icon('FileDown', S.FileDown);
export const FileText = /* @__PURE__ */ icon('FileText', S.FileText);
export const Filter = /* @__PURE__ */ icon('Filter', S.Filter);
export const Flame = /* @__PURE__ */ icon('Flame', S.Flame);
export const Flower2 = /* @__PURE__ */ icon('Flower2', S.Flower2);
export const GitBranch = /* @__PURE__ */ icon('GitBranch', S.GitBranch);
export const GitMerge = /* @__PURE__ */ icon('GitMerge', S.GitMerge);
export const Github = /* @__PURE__ */ icon('Github', S.Github);
export const Globe = /* @__PURE__ */ icon('Globe', S.Globe);
export const GripVertical = /* @__PURE__ */ icon('GripVertical', S.GripVertical);
export const Hash = /* @__PURE__ */ icon('Hash', S.Hash);
export const Heart = /* @__PURE__ */ icon('Heart', S.Heart);
export const HeartHandshake = /* @__PURE__ */ icon('HeartHandshake', S.HeartHandshake);
export const History = /* @__PURE__ */ icon('History', S.History);
export const Home = /* @__PURE__ */ icon('Home', S.Home);
export const Hourglass = /* @__PURE__ */ icon('Hourglass', S.Hourglass);
export const Image = /* @__PURE__ */ icon('Image', S.Image);
export const Images = /* @__PURE__ */ icon('Images', S.Images);
export const Info = /* @__PURE__ */ icon('Info', S.Info);
export const KeyRound = /* @__PURE__ */ icon('KeyRound', S.KeyRound);
export const Keyboard = /* @__PURE__ */ icon('Keyboard', S.Keyboard);
export const Layers = /* @__PURE__ */ icon('Layers', S.Layers);
export const ListOrdered = /* @__PURE__ */ icon('ListOrdered', S.ListOrdered);
export const Loader2 = /* @__PURE__ */ icon('Loader2', S.Loader2);
export const LocateFixed = /* @__PURE__ */ icon('LocateFixed', S.LocateFixed);
export const Lock = /* @__PURE__ */ icon('Lock', S.Lock);
export const LogOut = /* @__PURE__ */ icon('LogOut', S.LogOut);
export const Mail = /* @__PURE__ */ icon('Mail', S.Mail);
export const MapPin = /* @__PURE__ */ icon('MapPin', S.MapPin);
export const MapPinned = /* @__PURE__ */ icon('MapPinned', S.MapPinned);
export const Maximize2 = /* @__PURE__ */ icon('Maximize2', S.Maximize2);
export const Megaphone = /* @__PURE__ */ icon('Megaphone', S.Megaphone);
export const MessageCircle = /* @__PURE__ */ icon('MessageCircle', S.MessageCircle);
export const Mic = /* @__PURE__ */ icon('Mic', S.Mic);
export const Minimize2 = /* @__PURE__ */ icon('Minimize2', S.Minimize2);
export const Minus = /* @__PURE__ */ icon('Minus', S.Minus);
export const Moon = /* @__PURE__ */ icon('Moon', S.Moon);
export const Move = /* @__PURE__ */ icon('Move', S.Move);
export const Navigation = /* @__PURE__ */ icon('Navigation', S.Navigation);
export const Network = /* @__PURE__ */ icon('Network', S.Network);
export const Newspaper = /* @__PURE__ */ icon('Newspaper', S.Newspaper);
export const NotebookPen = /* @__PURE__ */ icon('NotebookPen', S.NotebookPen);
export const Pencil = /* @__PURE__ */ icon('Pencil', S.Pencil);
export const Phone = /* @__PURE__ */ icon('Phone', S.Phone);
export const Pin = /* @__PURE__ */ icon('Pin', S.Pin);
export const Play = /* @__PURE__ */ icon('Play', S.Play);
export const PlayCircle = /* @__PURE__ */ icon('PlayCircle', S.PlayCircle);
export const Plus = /* @__PURE__ */ icon('Plus', S.Plus);
export const Printer = /* @__PURE__ */ icon('Printer', S.Printer);
export const RefreshCw = /* @__PURE__ */ icon('RefreshCw', S.RefreshCw);
export const Rose = /* @__PURE__ */ icon('Rose', S.Rose);
export const RotateCcw = /* @__PURE__ */ icon('RotateCcw', S.RotateCcw);
export const RotateCw = /* @__PURE__ */ icon('RotateCw', S.RotateCw);
export const Save = /* @__PURE__ */ icon('Save', S.Save);
export const ScrollText = /* @__PURE__ */ icon('ScrollText', S.ScrollText);
export const Search = /* @__PURE__ */ icon('Search', S.Search);
export const Send = /* @__PURE__ */ icon('Send', S.Send);
export const Settings2 = /* @__PURE__ */ icon('Settings2', S.Settings2);
export const Share2 = /* @__PURE__ */ icon('Share2', S.Share2);
export const Shield = /* @__PURE__ */ icon('Shield', S.Shield);
export const ShieldAlert = /* @__PURE__ */ icon('ShieldAlert', S.ShieldAlert);
export const ShieldCheck = /* @__PURE__ */ icon('ShieldCheck', S.ShieldCheck);
export const Smartphone = /* @__PURE__ */ icon('Smartphone', S.Smartphone);
export const Space = /* @__PURE__ */ icon('Space', S.Space);
export const Sparkles = /* @__PURE__ */ icon('Sparkles', S.Sparkles);
export const Square = /* @__PURE__ */ icon('Square', S.Square);
export const Sun = /* @__PURE__ */ icon('Sun', S.Sun);
export const Table = /* @__PURE__ */ icon('Table', S.Table);
export const Tag = /* @__PURE__ */ icon('Tag', S.Tag);
export const Target = /* @__PURE__ */ icon('Target', S.Target);
export const Trash = /* @__PURE__ */ icon('Trash', S.Trash);
export const Trash2 = /* @__PURE__ */ icon('Trash2', S.Trash2);
export const TrendingUp = /* @__PURE__ */ icon('TrendingUp', S.TrendingUp);
export const Type = /* @__PURE__ */ icon('Type', S.Type);
export const Undo2 = /* @__PURE__ */ icon('Undo2', S.Undo2);
export const Unlock = /* @__PURE__ */ icon('Unlock', S.Unlock);
export const Upload = /* @__PURE__ */ icon('Upload', S.Upload);
export const UploadCloud = /* @__PURE__ */ icon('UploadCloud', S.UploadCloud);
export const User = /* @__PURE__ */ icon('User', S.User);
export const UserCheck = /* @__PURE__ */ icon('UserCheck', S.UserCheck);
export const UserPlus = /* @__PURE__ */ icon('UserPlus', S.UserPlus);
export const Users = /* @__PURE__ */ icon('Users', S.Users);
export const Volume2 = /* @__PURE__ */ icon('Volume2', S.Volume2);
export const VolumeX = /* @__PURE__ */ icon('VolumeX', S.VolumeX);
export const X = /* @__PURE__ */ icon('X', S.X);
export const XCircle = /* @__PURE__ */ icon('XCircle', S.XCircle);
export const ZoomIn = /* @__PURE__ */ icon('ZoomIn', S.ZoomIn);
export const ZoomOut = /* @__PURE__ */ icon('ZoomOut', S.ZoomOut);
export const HouseIcon = /* @__PURE__ */ icon('HouseIcon', S.HouseIcon);
export const TreeIcon = /* @__PURE__ */ icon('TreeIcon', S.TreeIcon);
export const SquareFill = /* @__PURE__ */ icon('SquareFill', S.SquareFill);
