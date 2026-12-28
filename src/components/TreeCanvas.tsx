import { HeritageButton as PosterButton } from '../design-system';
import React, { useEffect, useRef, useState, useMemo, useCallback } from 'react';
import { displayTitle } from '../utils/personTitle';
import './tree-canvas-bg.css';
import { PulseLink, PulseRing, PulseAvatar } from './TreePulse';
import * as d3 from 'd3';
import { ProcessedPerson, FamilyTreeProcessed } from '../types/family';
import {
  BRANCH_COLORS,
  getArabicInitial,
  searchFamilyMembers,
  getQuadLineageName,
  normalizeArabic,
  getChildrenOfSpouse,
  resolveMainFardanKey
} from '../data/treeManager';
import { ZoomIn, ZoomOut, RotateCcw, Target, Maximize2, Minimize2, Plus, Search, X, Users, Eye, EyeOff, Network, TreeIcon } from '../icons';
import { MemberAvatar, sanitizeAvatarUrl, markAvatarUrlFailed, getSilhouetteDataUri } from './MemberAvatar';

interface TreeCanvasProps {
  registry: FamilyTreeProcessed;
  selectedKey: string;
  onSelectPerson: (key: string, opts?: { reveal?: boolean; center?: boolean; openDrawer?: boolean }) => void;
  onClearSelection?: () => void;
  onAddChild: (parentKey: string, defaultGender?: 'm' | 'f') => void;
  expandedKeys: Set<string>;
  onToggleExpand: (key: string) => void;
  onExpandAll: () => void;
  onCollapseAll: () => void;
  filterBranch: string | null;
  onFilterBranch?: (branchKey: string | null) => void;
  onResetTree?: () => void;
  isFamilyMember?: boolean;
  showFemales?: boolean;
  onToggleFemales?: () => void;
  isAuthorized?: boolean;
  onPoster?: () => void;
  onOpenSearchResults?: (query: string) => void;
  isPrivacyRestricted?: boolean;
}

export interface D3GroupNodeData {
  isGroup: true;
  groupType: 'sons' | 'daughters';
  key: string;
  parentKey: string;
  parentPerson: ProcessedPerson;
  name: string;
  count: number;
  branch: string;
  gender: 'm' | 'f';
  childrenKeys?: string[];
}

function getPersonSubtitle(person: ProcessedPerson, registry: FamilyTreeProcessed): string {
  if (person.year) return `${person.gender === 'f' ? 'ولدت' : 'ولد'} ${person.year}م`;

  // Calculate offspring accurately for both males and females across all branches & generations
  let sons = 0;
  let daughters = 0;

  if (person.gender === 'f') {
    const seen = new Set<string>();
    (person.spouses || []).forEach(sp => {
      const spInfo = getChildrenOfSpouse(person.key, sp, registry.people);
      spInfo.all.forEach(c => {
        if (!c.deleted && !seen.has(c.key)) {
          seen.add(c.key);
          if (c.gender === 'f') daughters++;
          else sons++;
        }
      });
    });
    (person.childrenKeys || []).forEach(ck => {
      const c = registry.people.get(ck);
      if (c && !c.deleted && !seen.has(c.key)) {
        seen.add(c.key);
        if (c.gender === 'f') daughters++;
        else sons++;
      }
    });
  } else {
    const validChildren = person.childrenKeys
      .map(k => registry.people.get(k))
      .filter((c): c is ProcessedPerson => !!c && !c.deleted);
    sons = validChildren.filter(c => c.gender !== 'f').length;
    daughters = validChildren.filter(c => c.gender === 'f').length;
  }

  if (sons > 0 && daughters > 0) {
    return `${sons} ${sons === 1 ? 'ابن' : 'أبناء'} · ${daughters} ${daughters === 1 ? 'بنت' : 'بنات'}`;
  }
  if (daughters > 0) {
    return `${daughters} ${daughters === 1 ? 'بنت' : 'بنات'}`;
  }
  if (sons > 0) {
    return `${sons} ${sons === 1 ? 'ابن' : 'أبناء'}`;
  }

  if (person.spouses && person.spouses.length > 0) {
    return person.gender === 'f' ? `زوجة ${person.spouses[0].name}` : 'متزوج';
  }

  return '';
}

function getPersonMainBranch(
  person: ProcessedPerson,
  people: Map<string, ProcessedPerson>
): 'ayoub' | 'mohammad' | 'hussain' | null {
  let cur: ProcessedPerson | undefined = person;
  let guard = 0;
  while (cur && guard++ < 60) {
    if (cur.key === 'ot3' || cur.key === 'oF' || cur.key === 'o13') {
      return 'ayoub';
    }
    if (cur.key === 'o4') {
      return 'mohammad';
    }
    if (cur.key === 'o15') {
      return 'hussain';
    }
    if (!cur.parentKey) break;
    cur = people.get(cur.parentKey);
  }
  if (person.branch === 'b2') return 'ayoub';
  if (person.branch === 'b1') return 'mohammad';
  if (person.branch === 'b3') return 'hussain';
  return null;
}

export const TreeCanvas: React.FC<TreeCanvasProps> = ({
  registry,
  selectedKey,
  onSelectPerson,
  onClearSelection,
  onAddChild,
  expandedKeys,
  onToggleExpand,
  onExpandAll,
  onCollapseAll,
  filterBranch,
  onFilterBranch,
  onResetTree,
  isFamilyMember,
  isAuthorized = false,
  onPoster,
  onOpenSearchResults,
  isPrivacyRestricted = false,
  showFemales = true,
  onToggleFemales,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const zoomGRef = useRef<SVGGElement | null>(null);
  const zoomBehaviorRef = useRef<d3.ZoomBehavior<SVGSVGElement, unknown> | null>(null);
  const pointerDownPosRef = useRef<{ x: number; y: number } | null>(null);
  const pendingCenterKeyRef = useRef<{ key: string; scale?: number } | null>(null);

  const defaultFardanKey = useMemo(() => resolveMainFardanKey(registry.people), [registry.people]);

  const [currentZoom, setCurrentZoom] = useState<number>(0.85);
  // اتجاه الشجرة: أفقي (h) أو عمودي (v)، ويُحفظ في الجهاز
  const [orientation, setOrientation] = useState<'h' | 'v'>(() => {
    try {
      return localStorage.getItem('alfardan-tree-orientation') === 'v' ? 'v' : 'h';
    } catch {
      return 'h';
    }
  });
  const toggleOrientation = () => {
    const next = orientation === 'v' ? 'h' : 'v';
    setOrientation(next);
    try {
      localStorage.setItem('alfardan-tree-orientation', next);
    } catch {
      /* تجاهل */
    }
    // بعد إعادة الرسم: التركيز على الشخص المحدد
    pendingCenterKeyRef.current = { key: selectedKey || defaultFardanKey, scale: 0.85 };
  };
  // Track manually collapsed sons/daughters group sections
  const [collapsedGroupKeys, setCollapsedGroupKeys] = useState<Set<string>>(new Set());

  const handleToggleGroup = useCallback((groupKey: string) => {
    setCollapsedGroupKeys(prev => {
      const next = new Set(prev);
      if (next.has(groupKey)) {
        next.delete(groupKey);
      } else {
        next.add(groupKey);
      }
      return next;
    });
  }, []);

  // Quick Search within Interactive Tree
  const [quickSearchQuery, setQuickSearchQuery] = useState('');
  const [isQuickSearchOpen, setIsQuickSearchOpen] = useState(false);
  const quickSearchRef = useRef<HTMLDivElement>(null);

  const quickResults = useMemo(() => {
    if (!quickSearchQuery.trim()) return [];
    return searchFamilyMembers(quickSearchQuery, registry.people, 20, { excludeFemales: isPrivacyRestricted });
  }, [quickSearchQuery, registry, isPrivacyRestricted]);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (quickSearchRef.current && !quickSearchRef.current.contains(event.target as Node)) {
        setIsQuickSearchOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSelectFromQuickSearch = (key: string) => {
    setQuickSearchQuery('');
    setIsQuickSearchOpen(false);
    // Ensure any manually collapsed Sons/Daughters group along this person's ancestors is expanded
    setCollapsedGroupKeys(prev => {
      if (prev.size === 0) return prev;
      const next = new Set(prev);
      let cur = registry.people.get(key);
      let guard = 0;
      while (cur && guard++ < 100) {
        if (!cur.parentKey) break;
        next.delete(`group_sons_${cur.parentKey}`);
        next.delete(`group_daughters_${cur.parentKey}`);
        cur = registry.people.get(cur.parentKey);
      }
      return next;
    });
    onSelectPerson(key, { reveal: true, center: true });
  };

  const NODE_HEIGHT = 44;
  const NODE_AVATAR_RADIUS = 15;
  const LEVEL_SPACING = 210;
  const SIBLING_SPACING = 56;
  // الاتجاه العمودي: الأجيال من الأعلى إلى الأسفل، والإخوة متجاورون (الأكبر يميناً)
  const V_LEVEL_SPACING = 104;
  const V_SIBLING_SPACING = 172;
  const isVertical = orientation === 'v';
  /** موضع البطاقة على الشاشة حسب الاتجاه */
  const posOf = (n: { x?: number; y?: number }) =>
    isVertical ? { x: -(n.x ?? 0), y: n.y ?? 0 } : { x: -(n.y ?? 0), y: n.x ?? 0 };

  // Build the hierarchical tree data structure based on expandedKeys
  // and splitting into Sons & Daughters sections when daughters exist
  const hierarchyData = useMemo(() => {
    const rootPerson = registry.people.get(registry.rootKey);
    if (!rootPerson) return null;

    function buildNode(person: ProcessedPerson): any {
      if (person.deleted) return null;
      if (filterBranch && person.branch !== 'b0' && person.branch !== filterBranch) {
        return null;
      }

      const isExpanded = expandedKeys.has(person.key);

      // Deduplicate valid children by key (and exact duplicate added entries) without hiding distinct siblings
      const seenChildKeys = new Set<string>();
      const seenAddedSignatures = new Set<string>();
      const uniqueChildren: ProcessedPerson[] = [];

      for (const ck of person.childrenKeys) {
        if (seenChildKeys.has(ck)) continue;
        const c = registry.people.get(ck);
        if (!c || c.deleted) continue;
        seenChildKeys.add(ck);

        if (c.isNew) {
          const exactName = (c.name || '').trim();
          const motherTag = c.mother?.personKey || c.mother?.name || '';
          const addedSig = `${exactName}_${c.gender || 'm'}_${motherTag}`;
          if (seenAddedSignatures.has(addedSig) && c.childrenKeys.length === 0) {
            continue;
          }
          seenAddedSignatures.add(addedSig);
        }

        uniqueChildren.push(c);
      }

      const sons = uniqueChildren.filter(c => c.gender !== 'f');
      const daughters = (isPrivacyRestricted || showFemales === false) ? [] : uniqueChildren.filter(c => c.gender === 'f');

      // Rule:
      // If the individual has daughters (daughters.length > 0):
      // Two sections emerge from him:
      // 1) Section for Sons (if sons.length > 0)
      // 2) Section for Daughters
      // If the individual did NOT have daughters:
      // The daughters section does NOT appear; his sons emerge directly.
      if (daughters.length > 0) {
        const sections: any[] = [];

        // 1. Sons Section (if any sons exist)
        if (sons.length > 0) {
          const sonsGroupKey = `group_sons_${person.key}`;
          const isSonsExpanded = !collapsedGroupKeys.has(sonsGroupKey);
          const builtSons = sons.map(buildNode).filter(Boolean);

          sections.push({
            isGroup: true,
            groupType: 'sons',
            key: sonsGroupKey,
            parentKey: person.key,
            parentPerson: person,
            name: 'الأبناء (الرجال)',
            count: sons.length,
            branch: person.branch,
            gender: 'm',
            children: isExpanded && isSonsExpanded ? builtSons : null,
            _allChildren: builtSons,
          });
        }

        // 2. Daughters Section (always added because daughters.length > 0)
        const daughtersGroupKey = `group_daughters_${person.key}`;
        const isDaughtersExpanded = !collapsedGroupKeys.has(daughtersGroupKey);
        const builtDaughters = daughters.map(buildNode).filter(Boolean);

        sections.push({
          isGroup: true,
          groupType: 'daughters',
          key: daughtersGroupKey,
          parentKey: person.key,
          parentPerson: person,
          name: 'البنات',
          count: daughters.length,
          branch: person.branch,
          gender: 'f',
          children: isExpanded && isDaughtersExpanded ? builtDaughters : null,
          _allChildren: builtDaughters,
        });

        return {
          ...person,
          isGroup: false,
          children: isExpanded ? sections : null,
          _allChildren: sections
        };
      } else {
        // No daughters! Only sons (or no children at all)
        const builtSons = sons.map(buildNode).filter(Boolean);
        return {
          ...person,
          isGroup: false,
          children: isExpanded && builtSons.length > 0 ? builtSons : null,
          _allChildren: builtSons
        };
      }
    }

    const tree = buildNode(rootPerson);
    return tree ? d3.hierarchy(tree) : null;
  }, [registry, expandedKeys, filterBranch, collapsedGroupKeys, isPrivacyRestricted]);

  // Compute D3 Tree layout
  const { nodes, links } = useMemo(() => {
    if (!hierarchyData) return { nodes: [], links: [] };

    const treeLayout = d3.tree<any>()
      .nodeSize(isVertical ? [V_SIBLING_SPACING, V_LEVEL_SPACING] : [SIBLING_SPACING, LEVEL_SPACING])
      .separation((a, b) => (a.parent === b.parent ? (isVertical ? 1 : 1.05) : isVertical ? 1.12 : 1.25));

    const root = treeLayout(hierarchyData);
    const descendantNodes = root.descendants();
    const treeLinks = root.links();

    return {
      nodes: descendantNodes,
      links: treeLinks
    };
  }, [hierarchyData, isVertical]);

  // Compute sequential upward ancestor lineage (from selected person up to Sheikh Ali / root)
  // For children of female family members (الأسباط), the patrilineal lineage does NOT extend up through their mother's ancestors.
  const { ancestorPersonKeys, ancestorD3Nodes, hasActiveLineage } = useMemo(() => {
    const personKeys = new Set<string>();
    const orderedChainKeys: string[] = [];

    if (selectedKey) {
      let cur = registry.people.get(selectedKey);
      let guard = 0;
      while (cur && guard++ < 100 && !personKeys.has(cur.key)) {
        personKeys.add(cur.key);
        orderedChainKeys.push(cur.key);
        if (!cur.parentKey) break;
        const parentPerson = registry.people.get(cur.parentKey);
        if (parentPerson?.gender === 'f') {
          break;
        }
        cur = parentPerson;
      }
    }

    const d3NodesSet = new Set<d3.HierarchyPointNode<any>>();
    if (orderedChainKeys.length > 0 && nodes.length > 0) {
      let deepestVisibleNode: d3.HierarchyPointNode<any> | undefined;
      for (const k of orderedChainKeys) {
        deepestVisibleNode = nodes.find(n => !n.data.isGroup && n.data.key === k);
        if (deepestVisibleNode) break;
      }
      if (deepestVisibleNode) {
        const deepestParentKey = deepestVisibleNode.data.parentKey;
        const deepestParent = deepestParentKey ? registry.people.get(deepestParentKey) : null;
        if (deepestParent?.gender === 'f') {
          // Stop lineage at the grandchild node itself; do not highlight upward through mother or group node
          d3NodesSet.add(deepestVisibleNode);
        } else {
          for (const anc of deepestVisibleNode.ancestors()) {
            d3NodesSet.add(anc);
            if (!anc.data.isGroup && anc.data.parentKey) {
              const p = registry.people.get(anc.data.parentKey);
              if (p?.gender === 'f') break;
            }
          }
        }
      }
    }

    return {
      ancestorPersonKeys: personKeys,
      ancestorD3Nodes: d3NodesSet,
      hasActiveLineage: personKeys.size > 0 && d3NodesSet.size > 0,
    };
  }, [selectedKey, registry, nodes]);

  // Layer links and nodes so the active lineage path always renders cleanly on top
  const { regularLinks, lineageLinks, regularNodes, lineageNodes } = useMemo(() => {
    const regLinks: d3.HierarchyLink<any>[] = [];
    const linLinks: d3.HierarchyLink<any>[] = [];
    for (const link of links) {
      const isSourceFemaleMother = !link.source.data.isGroup && link.source.data.gender === 'f';
      const isSourceFemaleGroup = !!link.source.data.isGroup && link.source.data.parentPerson?.gender === 'f';
      if (
        !isSourceFemaleMother &&
        !isSourceFemaleGroup &&
        ancestorD3Nodes.has(link.source) &&
        ancestorD3Nodes.has(link.target)
      ) {
        linLinks.push(link);
      } else {
        regLinks.push(link);
      }
    }

    const regNodes: d3.HierarchyPointNode<any>[] = [];
    const linNodes: d3.HierarchyPointNode<any>[] = [];
    for (const node of nodes) {
      const isNodeOnLineage =
        ancestorD3Nodes.has(node) || (!node.data.isGroup && ancestorPersonKeys.has(node.data.key));
      if (isNodeOnLineage) {
        linNodes.push(node);
      } else {
        regNodes.push(node);
      }
    }

    return {
      regularLinks: regLinks,
      lineageLinks: linLinks,
      regularNodes: regNodes,
      lineageNodes: linNodes,
    };
  }, [links, nodes, ancestorD3Nodes, ancestorPersonKeys]);

  // نبضة خط النسب: تبدأ من أول بطاقة في الخط (قد لا تكون جذر الشجرة لأبناء البنات)
  const pulse = { run: selectedKey, total: lineageLinks.length };
  const lineageTopDepth = lineageLinks.length > 0 ? Math.min(...lineageLinks.map(l => l.source.depth)) : Math.min(...lineageNodes.map(n => n.depth));

  // Center view on a specific person
  const centerOnKey = useCallback((targetKey: string, scale?: number) => {
    if (!svgRef.current || !zoomBehaviorRef.current) return;
    const svg = d3.select(svgRef.current);
    const targetNode = nodes.find(n => n.data.key === targetKey);
    const width = svgRef.current.clientWidth || window.innerWidth;
    const height = svgRef.current.clientHeight || window.innerHeight;

    const k = scale || currentZoom;

    // In our RTL tree: horizontal position is -n.y, vertical is n.x (أو العكس في العمودي)
    const targetPos = targetNode ? posOf(targetNode) : { x: 0, y: 0 };
    const targetX = targetPos.x;
    const targetY = targetPos.y;

    // Offset slightly to leave room for the right sidebar on desktop
    const offsetX = width > 768 ? width * 0.42 : width * 0.5;
    const offsetY = isVertical ? height * 0.34 : height * 0.48;

    const transform = d3.zoomIdentity
      .translate(offsetX - targetX * k, offsetY - targetY * k)
      .scale(k);

    svg.transition().duration(550).ease(d3.easeCubicOut).call(zoomBehaviorRef.current.transform, transform);
  }, [nodes, currentZoom, isVertical]);

  // Complete any pending center request once revealed nodes appear in layout
  useEffect(() => {
    const pending = pendingCenterKeyRef.current;
    if (!pending) return;
    if (nodes.some(n => n.data.key === pending.key)) {
      pendingCenterKeyRef.current = null;
      centerOnKey(pending.key, pending.scale);
    }
  }, [nodes, centerOnKey]);

  // Initialize D3 Zoom & center on selected person or primary Grandfather Fardan (am_mvzm8u6pyafp)
  useEffect(() => {
    if (!svgRef.current || !zoomGRef.current) return;

    const svg = d3.select(svgRef.current);
    const g = d3.select(zoomGRef.current);

    const zoom = d3.zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.15, 2.5])
      .on('zoom', (event) => {
        g.attr('transform', event.transform);
        setCurrentZoom(event.transform.k);
      });

    zoomBehaviorRef.current = zoom;
    svg.call(zoom).on('dblclick.zoom', null);

    const initialTargetKey = selectedKey || defaultFardanKey;
    if (!selectedKey) {
      onSelectPerson(defaultFardanKey, { reveal: true, openDrawer: false });
    }
    if (nodes.some(n => n.data.key === initialTargetKey)) {
      centerOnKey(initialTargetKey, 0.85);
    } else {
      onSelectPerson(initialTargetKey, { reveal: true, openDrawer: false });
      pendingCenterKeyRef.current = { key: initialTargetKey, scale: 0.85 };
    }
  }, []);

  // Handle Zoom In
  const handleZoomIn = () => {
    if (!svgRef.current || !zoomBehaviorRef.current) return;
    d3.select(svgRef.current).transition().duration(250).call(zoomBehaviorRef.current.scaleBy, 1.3);
  };

  // Handle Zoom Out
  const handleZoomOut = () => {
    if (!svgRef.current || !zoomBehaviorRef.current) return;
    d3.select(svgRef.current).transition().duration(250).call(zoomBehaviorRef.current.scaleBy, 1 / 1.3);
  };

  // Handle Reset to Grandfather Fardan (son of Abdulhussain, father of Mohammad & Hussain)
  const handleResetToFardan = () => {
    onSelectPerson(defaultFardanKey, { reveal: true });
    if (nodes.some(n => n.data.key === defaultFardanKey)) {
      centerOnKey(defaultFardanKey, 0.85);
    } else {
      pendingCenterKeyRef.current = { key: defaultFardanKey, scale: 0.85 };
    }
  };

  // Curve generator for connecting links (RTL: right to left)
  const generateLinkPath = (link: d3.HierarchyLink<any>) => {
    const sp = posOf(link.source);
    const tp = posOf(link.target);
    const sourceX = sp.x;
    const sourceY = sp.y;
    const targetX = tp.x;
    const targetY = tp.y;

    const isSourceGroup = !!link.source.data.isGroup;
    const isTargetGroup = !!link.target.data.isGroup;

    if (isVertical) {
      // من أسفل بطاقة الأب إلى أعلى بطاقة الابن
      const sy = sourceY + (isSourceGroup ? 18 : NODE_HEIGHT / 2);
      const ty = targetY - (isTargetGroup ? 18 : NODE_HEIGHT / 2);
      const midY = (sy + ty) / 2;
      return `M ${sourceX} ${sy} C ${sourceX} ${midY}, ${targetX} ${midY}, ${targetX} ${ty}`;
    }

    // Node card widths offset
    const sCardWidth = isSourceGroup ? 144 : 160;
    const tCardWidth = isTargetGroup ? 144 : 160;

    const sOffsetX = -sCardWidth / 2; // left edge of source (towards left in RTL)
    const tOffsetX = tCardWidth / 2;  // right edge of target (from right in RTL)

    const startX = sourceX + sOffsetX;
    const startY = sourceY;
    const endX = targetX + tOffsetX;
    const endY = targetY;

    const midX = (startX + endX) / 2;
    return `M ${startX} ${startY} C ${midX} ${startY}, ${midX} ${endY}, ${endX} ${endY}`;
  };

  return (
    <div className="tc-bg relative w-full h-full overflow-hidden select-none">
      {/* خلفية عاجية بنقش إسلامي خافت (tree-canvas-bg.css) */}
      <div className="tc-pattern" aria-hidden="true" />

      {/* SVG Canvas */}
      <svg
        ref={svgRef}
        className="w-full h-full cursor-grab active:cursor-grabbing"
        onPointerDown={(e) => {
          pointerDownPosRef.current = { x: e.clientX, y: e.clientY };
        }}
        onClick={(e) => {
          if (e.target !== svgRef.current || !onClearSelection || !selectedKey) return;
          const start = pointerDownPosRef.current;
          if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 6) {
            return;
          }
          onClearSelection();
        }}
      >
        <defs>
          <clipPath id="avatar-clip">
            <circle cx="0" cy="0" r={NODE_AVATAR_RADIUS} />
          </clipPath>
          <filter id="card-shadow" x="-10%" y="-10%" width="120%" height="130%">
            <feDropShadow dx="0" dy="2" stdDeviation="3" floodColor="#121714" floodOpacity="0.08" />
          </filter>
          <filter id="card-shadow-active" x="-15%" y="-15%" width="130%" height="140%">
            <feDropShadow dx="0" dy="4" stdDeviation="6" floodColor="#059669" floodOpacity="0.25" />
          </filter>
          <filter id="card-shadow-lineage" x="-15%" y="-20%" width="130%" height="150%">
            <feDropShadow dx="0" dy="3" stdDeviation="4.5" floodColor="var(--hds-emerald)" floodOpacity="0.2" />
          </filter>
          <linearGradient id="gold-node-gradient" x1="100%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#fefce8" />
            <stop offset="100%" stopColor="#fef08a" />
          </linearGradient>
          <linearGradient id="branch-ayoub-gradient" x1="100%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor={BRANCH_COLORS.b2.bg} />
            <stop offset="100%" stopColor={BRANCH_COLORS.b2.badge} />
          </linearGradient>
          <linearGradient id="branch-mohammad-gradient" x1="100%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor={BRANCH_COLORS.b1.bg} />
            <stop offset="100%" stopColor={BRANCH_COLORS.b1.badge} />
          </linearGradient>
          <linearGradient id="branch-hussain-gradient" x1="100%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor={BRANCH_COLORS.b3.bg} />
            <stop offset="100%" stopColor={BRANCH_COLORS.b3.badge} />
          </linearGradient>
        </defs>

        <g ref={zoomGRef}>
          {/* Links: non-lineage links first, active lineage path (with its pulse) on top */}
          <g className="links">
            {regularLinks.map((link, idx) => (
              <path
                key={`link-reg-${link.source.data.key}-${link.target.data.key}-${idx}`}
                d={generateLinkPath(link)}
                fill="none"
                stroke="var(--tp-idle)"
                strokeWidth={1.5}
                className="transition-all duration-200"
              />
            ))}
            {lineageLinks.map((link, idx) => {
              const d = generateLinkPath(link);
              return (
                <PulseLink key={`link-lineage-${link.target.data.key}`} d={d} step={idx} {...pulse} />
              );
            })}
          </g>

          {/* Nodes: unrelated nodes first, active lineage path nodes on top */}
          <g className="nodes">
            {[...regularNodes, ...lineageNodes].map(node => {
              const isGroupNode = !!node.data.isGroup;
              const isNodeOnLineage =
                ancestorD3Nodes.has(node) || (!isGroupNode && ancestorPersonKeys.has(node.data.key));

              // SECTION CARD (الأبناء / البنات)
              if (isGroupNode) {
                const group: D3GroupNodeData = node.data;
                const isSons = group.groupType === 'sons';
                const isExpanded = !collapsedGroupKeys.has(group.key);
                const cardWidth = 144;
                const cardHeight = 36;
                const { x: posX, y: posY } = posOf(node);

                return (
                  <g
                    key={`group-node-${group.key}`}
                    transform={`translate(${posX}, ${posY})`}
                    className="cursor-pointer group"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleToggleGroup(group.key);
                    }}
                  >
                    {isNodeOnLineage && <PulseRing width={cardWidth} height={cardHeight} radius={12} step={node.depth - lineageTopDepth} {...pulse} />}
                    {/* Background card */}
                    <rect
                      x={-cardWidth / 2}
                      y={-cardHeight / 2}
                      width={cardWidth}
                      height={cardHeight}
                      rx={12}
                      fill={isSons ? '#f0fdf4' : '#fff1f2'}
                      stroke={isNodeOnLineage ? 'var(--tp-line)' : isSons ? '#10b981' : '#f43f5e'}
                      strokeWidth={isNodeOnLineage ? 2 : 1.8}
                      filter={isNodeOnLineage ? 'url(#card-shadow-lineage)' : 'url(#card-shadow)'}
                      className="transition-all duration-200 group-hover:scale-[1.02]"
                    />

                    {/* Accent stripe on right edge (in RTL) */}
                    <rect
                      x={cardWidth / 2 - 5}
                      y={-cardHeight / 2 + 7}
                      width={3}
                      height={cardHeight - 14}
                      rx={1.5}
                      fill={isSons ? '#059669' : '#e11d48'}
                    />

                    {/* Emblem Icon */}
                    <g transform={`translate(${cardWidth / 2 - 18}, 0)`}>
                      <circle
                        cx="0"
                        cy="0"
                        r="9.5"
                        fill={isSons ? '#d1fae5' : '#ffe4e6'}
                        stroke={isSons ? '#34d399' : '#fbcfe8'}
                        strokeWidth="1"
                      />
                      <text
                        x="0"
                        y="1"
                        textAnchor="middle"
                        dominantBaseline="central"
                        fontSize="10"
                      >
                        {isSons ? '👨' : '🧕'}
                      </text>
                    </g>

                    {/* Title & Count Label */}
                    <g transform={`translate(${cardWidth / 2 - 34}, 0)`}>
                      <text
                        x="0"
                        y="-4"
                        textAnchor="start"
                        dominantBaseline="central"
                        fill={isSons ? '#065f46' : '#881337'}
                        fontSize="11"
                        fontWeight="700"
                        className="font-['Alexandria']"
                        direction="rtl"
                      >
                        {group.name}
                      </text>
                      <text
                        x="0"
                        y="8"
                        textAnchor="start"
                        dominantBaseline="central"
                        fill={isSons ? '#047857' : '#9f1239'}
                        fontSize="9"
                        fontWeight="600"
                        className="font-['Readex_Pro']"
                        direction="rtl"
                      >
                        {isSons
                          ? `${group.count} ${group.count === 1 ? 'ابن' : 'أبناء'}`
                          : `${group.count} ${group.count === 1 ? 'بنت' : 'بنات'}`}
                      </text>
                    </g>

                    {/* Collapse / Expand Toggle Button on left edge */}
                    <g
                      transform={isVertical ? `translate(0, ${cardHeight / 2 + 10})` : `translate(${-cardWidth / 2 - 10}, 0)`}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleToggleGroup(group.key);
                      }}
                      className="cursor-pointer transition-transform hover:scale-110"
                    >
                      <title>{isExpanded ? 'طي هذا القسم' : 'توسيع هذا القسم'}</title>
                      <circle
                        cx="0"
                        cy="0"
                        r="9"
                        fill={isExpanded ? (isNodeOnLineage ? 'var(--tp-fill)' : isSons ? '#065f46' : '#881337') : '#ffffff'}
                        stroke={isNodeOnLineage ? 'var(--tp-line)' : isSons ? '#10b981' : '#f43f5e'}
                        strokeWidth={isNodeOnLineage ? '1.8' : '1.5'}
                      />
                      <text
                        x="0"
                        y="1"
                        textAnchor="middle"
                        dominantBaseline="central"
                        fill={isExpanded ? '#ffffff' : (isSons ? '#065f46' : '#881337')}
                        fontSize="9.5"
                        fontWeight="bold"
                      >
                        {isExpanded ? '−' : '+'}
                      </text>
                    </g>

                    {/* Quick Add Child to this section (Authorized Only) */}
                    {isAuthorized && (
                      <g
                        transform={`translate(${-cardWidth / 2 + 10}, ${-cardHeight / 2 + 2})`}
                        className="opacity-0 group-hover:opacity-100 transition-opacity"
                        onClick={(e) => {
                          e.stopPropagation();
                          onAddChild(group.parentKey, isSons ? 'm' : 'f');
                        }}
                      >
                        <title>{isSons ? 'إضافة ابن إلى هذا القسم' : 'إضافة ابنة إلى هذا القسم'}</title>
                        <circle cx="0" cy="0" r="8" fill={isSons ? '#059669' : '#e11d48'} />
                        <text
                          x="0"
                          y="1"
                          textAnchor="middle"
                          dominantBaseline="central"
                          fill="#ffffff"
                          fontSize="11"
                          fontWeight="bold"
                        >
                          +
                        </text>
                      </g>
                    )}
                  </g>
                );
              }

              // REGULAR PERSON NODE
              const person: ProcessedPerson = node.data;
              const isSelected = person.key === selectedKey;
              const isAncestorOnPath = isNodeOnLineage && !isSelected;
              const branchInfo = BRANCH_COLORS[person.branch] || BRANCH_COLORS.b0;
              const isFardan = person.key === defaultFardanKey;
              const isFemale = person.gender === 'f';
              const parentPerson = person.parentKey ? registry.people.get(person.parentKey) : null;
              const isChildOfFemale = parentPerson?.gender === 'f';
              const isSibtLineage = Boolean(person.isSibtLineage || isChildOfFemale);
              const mainBranch = getPersonMainBranch(person, registry.people);
              const visibleChildrenCount = isPrivacyRestricted
                ? person.childrenKeys
                    .map(k => registry.people.get(k))
                    .filter(c => c && !c.deleted && c.gender !== 'f').length
                : person.childrenKeys.length;
              const hasChildren = visibleChildrenCount > 0;
              const isExpanded = expandedKeys.has(person.key);
              const portColor = isSibtLineage ? (isFemale ? '#f43f5e' : '#0d9488') : isFemale ? '#f43f5e' : branchInfo.accent;

              // Position coordinates: RTL flip
              const { x: posX, y: posY } = posOf(node);

              const cardWidth = 160;
              const cardHeight = NODE_HEIGHT;

              return (
                <g
                  key={`node-${person.key}`}
                  transform={`translate(${posX}, ${posY})`}
                  className="cursor-pointer group"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectPerson(person.key, { reveal: true });
                  }}
                >
                  {/* إطار النبضة حول بطاقات خط النسب */}
                  {isNodeOnLineage && <PulseRing width={cardWidth} height={cardHeight} radius={14} step={node.depth - lineageTopDepth} {...pulse} selected={isSelected} />}

                  {/* Card Background */}
                  <rect
                    x={-cardWidth / 2}
                    y={-cardHeight / 2}
                    width={cardWidth}
                    height={cardHeight}
                    rx={14}
                    fill={
                      isSibtLineage
                        ? 'url(#gold-node-gradient)'
                        : isSelected
                        ? 'var(--tp-fill)'
                        : isFemale
                        ? '#fff1f2'
                        : mainBranch === 'ayoub'
                        ? 'url(#branch-ayoub-gradient)'
                        : mainBranch === 'mohammad'
                        ? 'url(#branch-mohammad-gradient)'
                        : mainBranch === 'hussain'
                        ? 'url(#branch-hussain-gradient)'
                        : '#ffffff'
                    }
                    stroke={
                      isNodeOnLineage
                        ? 'var(--tp-line)'
                        : isSibtLineage
                        ? (isFemale ? '#fb7185' : '#14b8a6')
                        : isFemale
                        ? (mainBranch === 'ayoub'
                            ? BRANCH_COLORS.b2.accent
                            : mainBranch === 'mohammad'
                            ? BRANCH_COLORS.b1.accent
                            : mainBranch === 'hussain'
                            ? BRANCH_COLORS.b3.accent
                            : '#f43f5e')
                        : isFardan
                        ? '#d97706'
                        : mainBranch === 'ayoub'
                        ? BRANCH_COLORS.b2.border
                        : mainBranch === 'mohammad'
                        ? BRANCH_COLORS.b1.border
                        : mainBranch === 'hussain'
                        ? BRANCH_COLORS.b3.border
                        : '#e2e8f0'
                    }
                    strokeWidth={
                      isNodeOnLineage || isSibtLineage
                        ? 2
                        : isFemale
                        ? 3
                        : isFardan
                        ? 2
                        : 1
                    }
                    filter={isNodeOnLineage ? 'url(#card-shadow-lineage)' : 'url(#card-shadow)'}
                    className={`transition-all duration-200 ${
                      isNodeOnLineage ? '' : 'group-hover:stroke-[#059669]'
                    }`}
                  />

                  {/* نقطة وصل بلون الفرع حيث يدخل الخط: يمين البطاقة أفقياً، وأعلاها عمودياً */}
                  <path
                    d={isVertical
                      ? `M -10 ${-cardHeight / 2} A 10 10 0 0 1 10 ${-cardHeight / 2}`
                      : `M ${cardWidth / 2} ${-cardHeight / 2 + 10} A 10 10 0 0 1 ${cardWidth / 2} ${cardHeight / 2 - 10}`}
                    fill={portColor}
                    stroke={portColor}
                    strokeWidth={3.5}
                    strokeLinecap="round"
                  />

                  {/* Avatar / Photo Container */}
                  <g transform={`translate(${cardWidth / 2 - 24}, 0)`}>
                    <PulseAvatar step={node.depth - lineageTopDepth} {...pulse} active={isNodeOnLineage} selected={isSelected}>
                    <circle
                      cx="0"
                      cy="0"
                      r={NODE_AVATAR_RADIUS}
                      fill={isSibtLineage ? (isFemale ? '#fff1f2' : '#f0fdfa') : isFemale ? '#fff1f2' : branchInfo.bg}
                      stroke={isSibtLineage ? (isFemale ? '#fda4af' : '#5eead4') : isFemale ? '#fbcfe8' : branchInfo.border}
                      strokeWidth={1}
                    />
                    {/* Default silhouette (man / woman) shown when there is no photo or the photo fails to load */}
                    <image
                      href={getSilhouetteDataUri(isFemale ? 'f' : 'm')}
                      x={-NODE_AVATAR_RADIUS}
                      y={-NODE_AVATAR_RADIUS}
                      width={NODE_AVATAR_RADIUS * 2}
                      height={NODE_AVATAR_RADIUS * 2}
                      clipPath="url(#avatar-clip)"
                      preserveAspectRatio="xMidYMid slice"
                    />
                    {(() => {
                      const safeNodePhoto = sanitizeAvatarUrl(person.photo, person.key);
                      if (!safeNodePhoto) return null;
                      return (
                        <image
                          href={safeNodePhoto}
                          x={-NODE_AVATAR_RADIUS}
                          y={-NODE_AVATAR_RADIUS}
                          width={NODE_AVATAR_RADIUS * 2}
                          height={NODE_AVATAR_RADIUS * 2}
                          clipPath="url(#avatar-clip)"
                          preserveAspectRatio="xMidYMid slice"
                          onError={(e) => {
                            markAvatarUrlFailed(safeNodePhoto);
                            (e.currentTarget as SVGElement).style.display = 'none';
                          }}
                        />
                      );
                    })()}
                    </PulseAvatar>
                  </g>

                  {/* Person Name & Subtitle */}
                  {(() => {
                    const subtitle = getPersonSubtitle(person, registry);
                    const maxLen = person.isDeceased ? 11 : 14;
                    const displayName = person.name.length > maxLen ? person.name.slice(0, maxLen - 1) + '…' : person.name;

                    return (
                      <g transform={`translate(${cardWidth / 2 - 48}, 0)`}>
                        <text
                          x="0"
                          y={subtitle ? -5 : 1}
                          textAnchor="start"
                          dominantBaseline="central"
                          fill={
                            isSibtLineage
                              ? '#000000'
                              : isSelected
                              ? '#ffffff'
                              : isAncestorOnPath
                              ? '#000000'
                              : '#121714'
                          }
                          fontSize="13"
                          fontWeight={isNodeOnLineage || isFardan || isSibtLineage ? '700' : '600'}
                          className="font-['Readex_Pro']"
                          direction="rtl"
                        >
                          {displayName}
                        </text>

                        {/* Subtitle: Accurate sons & daughters counts, birth year, or title */}
                        {subtitle ? (
                          <text
                            x="0"
                            y={9}
                            textAnchor="start"
                            dominantBaseline="central"
                            fill={
                              isSibtLineage
                                ? '#1c1917'
                                : isSelected
                                ? '#d4d4d8'
                                : isAncestorOnPath
                                ? '#334155'
                                : '#64748b'
                            }
                            fontSize="9.5"
                            fontWeight={isAncestorOnPath || isSibtLineage ? '600' : '400'}
                            className="font-['Readex_Pro']"
                            direction="rtl"
                          >
                            {person.isDeceased && subtitle.length > 14
                              ? subtitle.slice(0, 13) + '…'
                              : subtitle}
                          </text>
                        ) : null}
                      </g>
                    );
                  })()}

                  {/* Deceased Mark: Large Black Circle at the FAR END of the box (طلب المستخدم: في أقصى المربع الذي فيه الاسم) */}
                  {person.isDeceased && (
                    <g transform={`translate(${-cardWidth / 2 + 19}, 0)`} className="cursor-help">
                      <title>{person.deathYear ? `متوفى (سنة الوفاة: ${person.deathYear}م)` : 'متوفى (رحمه الله)'}</title>
                      <circle
                        cx="0"
                        cy="0"
                        r="10"
                        fill="#09090b"
                        stroke={isSelected ? 'var(--tp-pulse)' : '#ffffff'}
                        strokeWidth="1.8"
                      />
                      <circle
                        cx="0"
                        cy="0"
                        r="4.5"
                        fill="#18181b"
                        stroke="#52525b"
                        strokeWidth="0.8"
                      />
                    </g>
                  )}

                  {isSelected && !person.isDeceased && <circle cx={-cardWidth / 2 + 19} cy={0} r={4.5} fill="var(--tp-pulse)" />}
                  {/* Expand / Collapse Button (Left side in RTL) */}
                  {hasChildren && (
                    <g
                      transform={isVertical ? `translate(0, ${cardHeight / 2 + 12})` : `translate(${-cardWidth / 2 - 12}, 0)`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleExpand(person.key);
                      }}
                      className="cursor-pointer transition-transform hover:scale-110"
                    >
                      <circle
                        cx="0"
                        cy="0"
                        r="11"
                        fill={isExpanded ? (isNodeOnLineage ? 'var(--tp-fill)' : '#121714') : '#ffffff'}
                        stroke={isNodeOnLineage ? 'var(--tp-line)' : isFemale ? '#fb7185' : '#94a3b8'}
                        strokeWidth={isNodeOnLineage ? '2' : '1.5'}
                      />
                      <text
                        x="0"
                        y="1"
                        textAnchor="middle"
                        dominantBaseline="central"
                        fill={isExpanded ? '#ffffff' : '#334155'}
                        fontSize="10"
                        fontWeight="700"
                      >
                        {isExpanded ? '−' : visibleChildrenCount}
                      </text>
                    </g>
                  )}

                  {/* Quick Add Child Button (appears on card hover - Authorized Only) */}
                  {isAuthorized && (
                    <g
                      transform={`translate(${-cardWidth / 2 + 10}, ${-cardHeight / 2 + 2})`}
                      className="opacity-0 group-hover:opacity-100 transition-opacity"
                      onClick={(e) => {
                        e.stopPropagation();
                        onAddChild(person.key);
                      }}
                    >
                      <title>إضافة ابن أو ابنة</title>
                      <circle cx="0" cy="0" r="9" fill={isFemale ? '#e11d48' : branchInfo.accent} />
                      <text
                        x="0"
                        y="1"
                        textAnchor="middle"
                        dominantBaseline="central"
                        fill="#ffffff"
                        fontSize="12"
                        fontWeight="bold"
                      >
                        +
                      </text>
                    </g>
                  )}
                </g>
              );
            })}
          </g>
        </g>
      </svg>

      {/* Unified Top Control Bar */}
      <div className="absolute top-4 right-4 left-4 z-30 pointer-events-none font-['Readex_Pro',sans-serif]">
        <div className="pointer-events-auto flex flex-col md:flex-row md:items-center md:justify-between gap-2 max-w-full">
          {/* Row 1: أزرار عصرية — الكل، إعادة الضبط، الاتجاه (أفقي/عمودي)، البنات */}
          <div className="flex flex-row items-center justify-between gap-1 md:gap-2.5 w-full md:w-fit py-0.5">
            {/* الكل (عدد الأفراد) */}
            <button
              type="button"
              onClick={() => onFilterBranch?.(null)}
              title="عرض كل الفروع"
              aria-label={`عرض كل الفروع (${registry.stats.totalCount} فرداً)`}
              className="min-h-[44px] flex items-center justify-center flex-shrink-0 cursor-pointer rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500"
            >
              <span
                className={`h-[34px] px-2.5 rounded-full border flex items-center gap-1 text-[11px] md:text-xs font-bold shadow-sm motion-safe:transition-colors ${
                  filterBranch === null ? 'bg-emerald-900 text-amber-200 border-emerald-700' : 'bg-white text-slate-700 border-slate-200'
                }`}
              >
                <Users className="w-3.5 h-3.5 flex-shrink-0" />
                {registry.stats.totalCount}
              </span>
            </button>

            {/* لوحة الشجرة للطباعة */}
            {onPoster && (
              <PosterButton variant="gold" size="sm" className="flex-shrink-0 !px-2.5 !gap-1.5 !text-[11px] md:!text-xs whitespace-nowrap" onClick={onPoster} title="صمّم لوحة شجرة عائلتك" aria-label="صمّم لوحة شجرة عائلتك">
                <TreeIcon className="w-4 h-4 flex-shrink-0" />
                <span className="lg:hidden">صمّم لوحتك</span>
                <span className="hidden lg:inline">صمّم لوحة شجرة عائلتك</span>
              </PosterButton>
            )}

            {/* أفقي ↔ عمودي (مفتاح منزلق مثل الشمس والقمر) */}
            <button
              type="button"
              role="switch"
              aria-checked={isVertical}
              onClick={toggleOrientation}
              title={isVertical ? 'عرض الشجرة أفقياً' : 'عرض الشجرة عمودياً'}
              aria-label={isVertical ? 'الشجرة عمودية — التحويل إلى أفقي' : 'الشجرة أفقية — التحويل إلى عمودي'}
              className="min-h-[44px] flex items-center justify-center flex-shrink-0 cursor-pointer rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500"
            >
              <span
                dir="ltr"
                className="relative w-[64px] h-[32px] rounded-full border flex items-center justify-between px-[7px] shadow-sm bg-emerald-50 border-emerald-200 motion-safe:transition-colors motion-safe:duration-300"
              >
                <Network className="w-[14px] h-[14px] text-emerald-700/45 rotate-90" />
                <Network className="w-[14px] h-[14px] text-emerald-700/45" />
                <span
                  className={`absolute top-[3px] left-[3px] w-[24px] h-[24px] rounded-full shadow-md flex items-center justify-center bg-emerald-800 ring-1 ring-amber-300 motion-safe:transition-all motion-safe:duration-300 ease-out ${
                    isVertical ? 'translate-x-[32px]' : 'translate-x-0'
                  }`}
                >
                  <Network className={`w-[13px] h-[13px] text-amber-300 motion-safe:transition-transform motion-safe:duration-300 ${isVertical ? '' : 'rotate-90'}`} />
                </span>
              </span>
            </button>

            {/* إظهار/إخفاء البنات (لأفراد العائلة) */}
            {isFamilyMember && onToggleFemales && (
              <button
                type="button"
                role="switch"
                aria-checked={showFemales !== false}
                onClick={onToggleFemales}
                title={showFemales === false ? 'إظهار البنات في الشجرة' : 'إخفاء البنات في الشجرة'}
                aria-label={showFemales === false ? 'البنات مخفيّات — إظهار البنات' : 'البنات ظاهرات — إخفاء البنات'}
                className="min-h-[44px] flex items-center justify-center flex-shrink-0 cursor-pointer rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500"
              >
                <span
                  dir="ltr"
                  className={`relative w-[64px] h-[32px] rounded-full border flex items-center justify-between px-[7px] shadow-sm motion-safe:transition-colors motion-safe:duration-300 ${
                    showFemales === false ? 'bg-slate-100 border-slate-300' : 'bg-rose-50 border-rose-200'
                  }`}
                >
                  <Eye className="w-[14px] h-[14px] text-rose-400/60" />
                  <EyeOff className="w-[14px] h-[14px] text-slate-400/70" />
                  <span
                    className={`absolute top-[3px] left-[3px] w-[24px] h-[24px] rounded-full shadow-md flex items-center justify-center motion-safe:transition-all motion-safe:duration-300 ease-out ${
                      showFemales === false ? 'translate-x-[32px] bg-slate-600 ring-1 ring-slate-400' : 'translate-x-0 bg-white ring-1 ring-rose-300'
                    }`}
                  >
                    {showFemales === false ? <EyeOff className="w-[13px] h-[13px] text-white" /> : <Eye className="w-[13px] h-[13px] text-rose-500" />}
                  </span>
                </span>
              </button>
            )}
          </div>

          {/* Quick Search Bar */}
          <div
            ref={quickSearchRef}
            className="w-full md:w-auto md:flex-1 md:min-w-0 md:max-w-80 lg:max-w-88 bg-transparent pointer-events-auto relative"
          >
            <div className="relative bg-white/95 backdrop-blur-md rounded-2xl shadow-xl border border-slate-200/90 p-1 transition-all">
              <div className="relative flex items-center">
                <Search className="w-4 h-4 absolute right-3 text-emerald-700 pointer-events-none" />
                <input
                  type="text"
                  value={quickSearchQuery}
                  onChange={e => {
                    setQuickSearchQuery(e.target.value);
                    setIsQuickSearchOpen(true);
                  }}
                  onFocus={() => setIsQuickSearchOpen(true)}
                  onKeyDown={e => {
                    if (e.key === 'Enter' && quickSearchQuery.trim() && onOpenSearchResults) {
                      setIsQuickSearchOpen(false);
                      onOpenSearchResults(quickSearchQuery.trim());
                    }
                  }}
                  placeholder="بحث سريع في الشجرة..."
                  className="w-full pr-9 pl-8 py-2 bg-slate-50 hover:bg-slate-100/70 focus:bg-white text-xs text-slate-800 placeholder-slate-400 font-medium rounded-xl border border-transparent focus:border-emerald-500 focus:outline-none transition-all"
                />
                {quickSearchQuery && (
                  <button
                    onClick={() => {
                      setQuickSearchQuery('');
                      setIsQuickSearchOpen(false);
                    }}
                    className="absolute left-2.5 p-0.5 text-slate-400 hover:text-slate-600 rounded-full cursor-pointer"
                    title="مسح"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* إعادة الضبط: تحت طرف البحث، وتختفي أثناء عرض نتائجه */}
            {onResetTree && !isQuickSearchOpen && (
              <button
                type="button"
                onClick={onResetTree}
                title="إعادة ضبط الشجرة والتركيز على الجد فردان"
                aria-label="إعادة ضبط الشجرة"
                className="absolute top-full left-0 mt-1 group min-h-[44px] min-w-[44px] flex items-center justify-center flex-shrink-0 cursor-pointer rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500"
              >
                <span className="w-[34px] h-[34px] rounded-full border bg-amber-50 border-amber-300 shadow-sm flex items-center justify-center motion-safe:transition-transform group-active:scale-90">
                  <RotateCcw className="w-4 h-4 text-amber-600 motion-safe:transition-transform motion-safe:duration-500 group-hover:-rotate-180" />
                </span>
              </button>
            )}
            {/* Quick Search Autocomplete Dropdown */}
            {isQuickSearchOpen && quickSearchQuery.trim().length > 0 && (
              <div className="absolute top-full right-0 left-0 mt-2 bg-white rounded-2xl shadow-2xl border border-slate-200 max-h-80 overflow-y-auto z-40 p-1.5 animate-in fade-in">
                <div className="flex items-center justify-between px-2.5 py-1.5 border-b border-slate-100 text-[10px] font-bold text-slate-500">
                  <span>المطابقات في الشجرة ({quickResults.length})</span>
                  {onOpenSearchResults && (
                    <button
                      onClick={() => {
                        setIsQuickSearchOpen(false);
                        onOpenSearchResults(quickSearchQuery.trim());
                      }}
                      className="text-emerald-800 hover:text-emerald-950 font-bold cursor-pointer"
                    >
                      إطار منفرد ⇱
                    </button>
                  )}
                </div>

                {quickResults.length === 0 ? (
                  <div className="p-4 text-center text-xs text-slate-500">
                    لا توجد نتائج تطابق "{quickSearchQuery}"
                  </div>
                ) : (
                  <div className="space-y-0.5 py-1">
                    {quickResults.map(result => {
                      const branchInfo = BRANCH_COLORS[result.branch] || BRANCH_COLORS.b0;
                      const parent = result.parentKey ? registry.people.get(result.parentKey) : null;

                      return (
                        <button
                          key={`quick-tree-res-${result.key}`}
                          onClick={() => handleSelectFromQuickSearch(result.key)}
                          className="w-full flex items-center justify-between p-2 hover:bg-emerald-50 rounded-xl transition-colors text-right cursor-pointer group"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div
                              className="w-9 h-9 rounded-xl flex items-center justify-center font-bold text-xs flex-shrink-0 shadow-2xs overflow-hidden relative"
                              style={{
                                backgroundColor: branchInfo.bg,
                                color: branchInfo.accent,
                                border: result.photo ? '1.5px solid #059669' : `1px solid ${branchInfo.border}`
                              }}
                            >
                              <MemberAvatar
                                src={result.photo}
                                personKey={result.key}
                                name={result.name}
                                gender={result.gender}
                                imgClassName="w-full h-full object-cover group-hover:scale-105 transition-transform"
                              />
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="block text-xs font-bold text-slate-800 group-hover:text-emerald-900 truncate">
                                  {result.name}
                                </span>
                                {result.photo && (
                                  <span className="text-[9px] px-1.5 py-0.2 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded font-medium">
                                    صورة 📷
                                  </span>
                                )}
                              </div>
                              <span className="block text-[10px] text-slate-500 truncate mt-0.5" title={getQuadLineageName(result.key, registry.people, 4)}>
                                {getQuadLineageName(result.key, registry.people, 4) || (parent ? `${result.gender === 'f' ? 'بنت' : 'بن'} ${parent.name}` : '')}
                                {result.branchName ? ` · ${result.branchName}` : ''}
                              </span>
                            </div>
                          </div>

                          <span className="text-[10px] px-2 py-0.5 bg-slate-100 text-slate-600 rounded-full flex-shrink-0 font-medium">
                            الجيل {result.generation}
                          </span>
                        </button>
                      );
                    })}

                    {onOpenSearchResults && (
                      <div className="pt-1.5 mt-1 border-t border-slate-100">
                        <button
                          onClick={() => {
                            setIsQuickSearchOpen(false);
                            onOpenSearchResults(quickSearchQuery.trim());
                          }}
                          className="w-full py-1.5 px-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 font-bold text-xs rounded-xl flex items-center justify-center gap-1 transition-colors cursor-pointer"
                        >
                          <span>عرض كامل النتائج في إطار منفرد ({quickResults.length})</span>
                          <span className="text-emerald-700">←</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Floating Canvas Controls (Bottom Left in RTL) */}
      <div className="sa-lift absolute bottom-4 left-3 sm:bottom-5 sm:left-5 z-20 flex items-center gap-1 sm:gap-1.5 bg-white/95 backdrop-blur-md px-2 sm:px-3 py-1.5 sm:py-2 rounded-2xl shadow-xl border border-slate-200 text-slate-700">
        <button
          onClick={handleZoomIn}
          title="تكبير"
          className="p-1.5 sm:p-2 hover:bg-slate-100 active:bg-slate-200 rounded-xl transition-colors"
        >
          <ZoomIn className="w-4 h-4 sm:w-5 sm:h-5" />
        </button>

        <button
          onClick={handleZoomOut}
          title="تصغير"
          className="p-1.5 sm:p-2 hover:bg-slate-100 active:bg-slate-200 rounded-xl transition-colors"
        >
          <ZoomOut className="w-4 h-4 sm:w-5 sm:h-5" />
        </button>

        <div className="w-[1px] h-5 sm:h-6 bg-slate-200 mx-0.5 sm:mx-1" />

        <button
          onClick={() => {
            const targetKey = selectedKey || defaultFardanKey;
            if (!selectedKey) {
              onSelectPerson(targetKey, { reveal: true, openDrawer: false });
            }
            if (nodes.some(n => n.data.key === targetKey)) {
              centerOnKey(targetKey);
            } else {
              onSelectPerson(targetKey, { reveal: true, openDrawer: false });
              pendingCenterKeyRef.current = { key: targetKey };
            }
          }}
          title="الانتقال إلى الشخص المحدد"
          className="flex items-center gap-1 px-2 py-1.5 hover:bg-slate-100 active:bg-slate-200 rounded-xl text-xs font-semibold transition-colors"
        >
          <Target className="w-4 h-4 text-emerald-600" />
          <span className="hidden sm:inline">المحدد</span>
        </button>

        {selectedKey && onClearSelection && (
          <button
            onClick={onClearSelection}
            title="إلغاء تحديد الفرد وإزالة تمييز المسار"
            className="flex items-center gap-1 px-2 py-1.5 hover:bg-slate-100 active:bg-slate-200 rounded-xl text-xs font-semibold text-zinc-900 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4 text-zinc-900" />
            <span className="hidden sm:inline">إلغاء التحديد</span>
          </button>
        )}

        <button
          onClick={handleResetToFardan}
          title="العودة إلى عمود النسب التأسيسي"
          className="flex items-center gap-1 px-2 py-1.5 hover:bg-slate-100 active:bg-slate-200 rounded-xl text-xs font-semibold transition-colors"
        >
          <RotateCcw className="w-4 h-4 text-amber-600" />
          <span className="hidden sm:inline">الأجداد</span>
        </button>

        <div className="w-[1px] h-5 sm:h-6 bg-slate-200 mx-0.5 sm:mx-1" />

        <button
          onClick={() => {
            setCollapsedGroupKeys(new Set());
            onExpandAll();
          }}
          title="توسيع جميع الفروع"
          className="flex items-center gap-1 px-2 py-1.5 hover:bg-slate-100 active:bg-slate-200 rounded-xl text-xs font-semibold transition-colors"
        >
          <Maximize2 className="w-4 h-4 text-blue-600" />
          <span className="hidden md:inline">توسيع الكل</span>
        </button>

        <button
          onClick={() => {
            setCollapsedGroupKeys(new Set());
            onCollapseAll();
          }}
          title="طي الشجرة"
          className="flex items-center gap-1 px-2 py-1.5 hover:bg-slate-100 active:bg-slate-200 rounded-xl text-xs font-semibold transition-colors"
        >
          <Minimize2 className="w-4 h-4 text-slate-600" />
          <span className="hidden md:inline">طي</span>
        </button>
      </div>

      {/* Quick Add floating action button for mobile - placed above canvas toolbar */}
      <button
        onClick={() => onAddChild(selectedKey || defaultFardanKey)}
        className="sa-lift md:hidden absolute bottom-18 left-3 z-20 flex items-center justify-center w-11 h-11 bg-emerald-800 text-white rounded-full shadow-2xl active:scale-95 transition-transform"
        title="إضافة ابن أو ابنة"
      >
        <Plus className="w-5 h-5" />
      </button>
    </div>
  );
};
