import React, { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Slider } from '@/components/ui/slider';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Plus, RefreshCw, Trash2, Edit3, ChevronDown, ChevronUp, MoreVertical, Type } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { InvestmentScenario } from '@/types/investment';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem
} from '@/components/ui/dropdown-menu';

type ScenarioStatus = InvestmentScenario['status'];

const statusLabels: Record<ScenarioStatus, string> = {
  open: '진행중',
  confirmed: '확정',
  invalidated: '무효'
};

const statusStyles: Record<ScenarioStatus, string> = {
  open: 'border-stone-600 text-stone-300 bg-stone-800/40',
  confirmed: 'border-emerald-500/40 text-emerald-400 bg-emerald-500/10',
  invalidated: 'border-rose-500/40 text-rose-400 bg-rose-500/10'
};

const emptyForm = {
  title: '',
  hypothesis: '',
  trigger: '',
  invalidation: '',
  status: 'open' as ScenarioStatus
};

const FONT_SCALE_STORAGE_KEY = 'scenario_tracker_font_scale';
const LEGACY_BODY_LG_PX = 18;
const BASE_BODY_PX = 16;
const FONT_SCALE_MIN = 1;
const FONT_SCALE_MAX = (LEGACY_BODY_LG_PX * 1.5) / BASE_BODY_PX; // 27px max when base is 16px
const FONT_SCALE_STEP = 0.01;

const clampFontScale = (value: number) => Math.min(FONT_SCALE_MAX, Math.max(FONT_SCALE_MIN, value));
const mapLegacyScale = (value: string) => {
  if (value === 'sm') return FONT_SCALE_MIN;
  if (value === 'lg') return LEGACY_BODY_LG_PX / BASE_BODY_PX;
  return 1;
};

interface ScenarioTrackerProps {
  userId?: string;
  readOnly?: boolean;
}

export const ScenarioTracker: React.FC<ScenarioTrackerProps> = ({ userId, readOnly }) => {
  const [scenarios, setScenarios] = useState<InvestmentScenario[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [expandedScenarios, setExpandedScenarios] = useState<Record<string, boolean>>({});
  const isReadOnly = Boolean(readOnly);
  const [fontScale, setFontScale] = useState<number>(() => {
    if (typeof window === 'undefined') return 1;
    const saved = window.localStorage.getItem(FONT_SCALE_STORAGE_KEY);
    if (!saved) return 1;
    if (saved === 'sm' || saved === 'md' || saved === 'lg') {
      return mapLegacyScale(saved);
    }
    const parsed = Number(saved);
    if (!Number.isFinite(parsed)) return 1;
    return clampFontScale(parsed);
  });

  useEffect(() => {
    window.localStorage.setItem(FONT_SCALE_STORAGE_KEY, fontScale.toFixed(3));
  }, [fontScale]);

  const fontScalePercent = Math.round(fontScale * 100);
  const titleTextStyle = {
    fontSize: `${(16 * fontScale).toFixed(2)}px`,
    lineHeight: fontScale >= 1.35 ? 1.45 : 1.5
  };
  const metaTextStyle = {
    fontSize: `${(13 * fontScale).toFixed(2)}px`,
    lineHeight: 1.45
  };
  const bodyTextStyle = {
    fontSize: `${(16 * fontScale).toFixed(2)}px`,
    lineHeight: fontScale >= 1.35 ? 1.75 : 1.65
  };

  const loadScenarios = async () => {
    try {
      setLoading(true);
      const { data: { user } } = await supabase.auth.getUser();
      const targetUserId = userId ?? user?.id;
      if (!targetUserId) {
        setScenarios([]);
        return;
      }
      const { data, error } = await supabase
        .from('investment_scenarios')
        .select('*')
        .eq('user_id', targetUserId)
        .order('created_at', { ascending: false });

      if (error) throw error;
      setScenarios((data || []) as InvestmentScenario[]);
    } catch (error) {
      console.error('❌ 시나리오 로드 실패:', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadScenarios();
  }, [userId]);

  useEffect(() => {
    if (isReadOnly) {
      setShowForm(false);
      setEditingId(null);
    }
  }, [isReadOnly]);

  const resetForm = () => {
    setForm(emptyForm);
    setEditingId(null);
  };

  const handleSave = async () => {
    if (isReadOnly) return;
    if (!form.title.trim()) {
      alert('제목을 입력해주세요.');
      return;
    }
    setSaving(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      if (editingId) {
        const { error } = await supabase
          .from('investment_scenarios')
          .update({
            title: form.title,
            hypothesis: form.hypothesis,
            trigger: form.trigger,
            invalidation: form.invalidation,
            status: form.status,
            updated_at: new Date().toISOString()
          })
          .eq('id', editingId)
          .eq('user_id', user.id);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('investment_scenarios')
          .insert({
            user_id: user.id,
            title: form.title,
            hypothesis: form.hypothesis,
            trigger: form.trigger,
            invalidation: form.invalidation,
            status: form.status
          });
        if (error) throw error;
      }

      resetForm();
      setShowForm(false);
      loadScenarios();
    } catch (error) {
      console.error('❌ 시나리오 저장 실패:', error);
      alert('시나리오 저장에 실패했습니다.');
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = (scenario: InvestmentScenario) => {
    if (isReadOnly) return;
    setEditingId(scenario.id);
    setForm({
      title: scenario.title,
      hypothesis: scenario.hypothesis || '',
      trigger: scenario.trigger || '',
      invalidation: scenario.invalidation || '',
      status: scenario.status
    });
    setShowForm(true);
  };

  const handleDelete = async (scenarioId: string) => {
    if (isReadOnly) return;
    if (!confirm('이 시나리오를 삭제할까요?')) return;
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const { error } = await supabase
        .from('investment_scenarios')
        .delete()
        .eq('id', scenarioId)
        .eq('user_id', user.id);
      if (error) throw error;
      loadScenarios();
    } catch (error) {
      console.error('❌ 시나리오 삭제 실패:', error);
      alert('시나리오 삭제에 실패했습니다.');
    }
  };

  const toggleScenario = (scenarioId: string) => {
    setExpandedScenarios(prev => ({
      ...prev,
      [scenarioId]: !prev[scenarioId]
    }));
  };

  const formatScenarioDate = (value: string) => {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;
    return date.toLocaleDateString('ko-KR', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    });
  };

  return (
    <Card className="terminal-panel border-stone-800 bg-[#0c120e]">
      <CardHeader className="pb-3 border-b border-stone-800/50">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle className="flex items-center gap-2 break-keep text-base text-stone-100">
            시나리오 트래커
          </CardTitle>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              className="border-stone-700 bg-[#101711] text-stone-300 hover:bg-[#142019] hover:text-emerald-200"
              onClick={loadScenarios}
              disabled={loading}
            >
              <RefreshCw className={`h-4 w-4 mr-2 ${loading ? 'animate-spin' : ''}`} />
              새로고침
            </Button>
            {!isReadOnly && (
              <Button
                size="sm"
                className="min-h-11 rounded-md bg-emerald-400 font-semibold text-stone-950 hover:bg-emerald-300"
                onClick={() => {
                  setShowForm(prev => !prev);
                  if (showForm) resetForm();
                }}
              >
                <Plus className="h-4 w-4 mr-2" />
                새 시나리오
              </Button>
            )}
          </div>
        </div>
      </CardHeader>

      {showForm && !isReadOnly && (
        <CardContent className="pt-4 space-y-4 border-b border-stone-800/50">
          <div className="space-y-2">
            <Label className="text-stone-400 text-sm">제목</Label>
            <Input
              value={form.title}
              onChange={(e) => setForm(prev => ({ ...prev, title: e.target.value }))}
              className="border-stone-700 bg-[#101711] text-white text-base"
              placeholder="핵심 시나리오 한 줄"
            />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label className="text-stone-400 text-sm">가정</Label>
              <Textarea
                value={form.hypothesis}
                onChange={(e) => setForm(prev => ({ ...prev, hypothesis: e.target.value }))}
                className="border-stone-700 bg-[#101711] text-white min-h-[120px] text-base"
                placeholder="핵심 가정"
              />
            </div>
            <div className="space-y-2">
              <Label className="text-stone-400 text-sm">트리거</Label>
              <Textarea
                value={form.trigger}
                onChange={(e) => setForm(prev => ({ ...prev, trigger: e.target.value }))}
                className="border-stone-700 bg-[#101711] text-white min-h-[120px] text-base"
                placeholder="확인해야 할 신호"
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label className="text-stone-400 text-sm">무효화 조건</Label>
            <Textarea
              value={form.invalidation}
              onChange={(e) => setForm(prev => ({ ...prev, invalidation: e.target.value }))}
              className="border-stone-700 bg-[#101711] text-white min-h-[100px] text-base"
              placeholder="시나리오가 깨지는 조건"
            />
          </div>
          <div className="space-y-2">
            <Label className="text-stone-400 text-sm">상태</Label>
            <Select
              value={form.status}
              onValueChange={(value) => setForm(prev => ({ ...prev, status: value as ScenarioStatus }))}
            >
              <SelectTrigger className="border-stone-700 bg-[#101711] text-white text-base">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="open">진행중</SelectItem>
                <SelectItem value="confirmed">확정</SelectItem>
                <SelectItem value="invalidated">무효</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-center gap-2">
            <Button onClick={handleSave} disabled={saving} className="bg-emerald-600 hover:bg-emerald-700">
              {saving ? '저장 중...' : editingId ? '수정 완료' : '저장'}
            </Button>
            <Button
              variant="outline"
              className="border-stone-700 text-stone-300 hover:bg-stone-800"
              onClick={() => {
                resetForm();
                setShowForm(false);
              }}
            >
              취소
            </Button>
          </div>
        </CardContent>
      )}

      <CardContent className="pt-4 space-y-3">
        {loading ? (
          <div className="text-stone-500 text-sm flex items-center gap-2">
            <RefreshCw className="h-4 w-4 animate-spin" />
            시나리오를 불러오는 중...
          </div>
        ) : scenarios.length === 0 ? (
          <div className="text-stone-500 text-sm">
            아직 등록된 시나리오가 없습니다.
          </div>
        ) : (
          scenarios.slice(0, 5).map((scenario) => {
            const isExpanded = !!expandedScenarios[scenario.id];
            return (
              <div key={scenario.id} className="space-y-2 rounded-md border border-stone-800 bg-[#080d0a] p-3">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 w-full">
                    <div
                      className={`text-stone-100 font-semibold ${
                        isExpanded ? 'whitespace-normal break-words' : 'truncate'
                      }`}
                      style={titleTextStyle}
                    >
                      {scenario.title}
                    </div>
                    <div className="mt-1 text-stone-400" style={metaTextStyle}>
                      작성일: <span className="font-mono tabular-nums text-stone-500">{formatScenarioDate(scenario.created_at)}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 flex-nowrap">
                    <Badge variant="outline" className={`shrink-0 ${statusStyles[scenario.status]}`} style={metaTextStyle}>
                      {statusLabels[scenario.status]}
                    </Badge>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="shrink-0 whitespace-nowrap px-2 text-stone-400 hover:bg-emerald-950/30 hover:text-emerald-200"
                      aria-label={isExpanded ? `${scenario.title} 접기` : `${scenario.title} 펼치기`}
                      onClick={() => toggleScenario(scenario.id)}
                    >
                      {isExpanded ? (
                        <>
                          <ChevronUp className="h-4 w-4 sm:mr-1" />
                          <span className="hidden sm:inline">접기</span>
                        </>
                      ) : (
                        <>
                          <ChevronDown className="h-4 w-4 sm:mr-1" />
                          <span className="hidden sm:inline">펼치기</span>
                        </>
                      )}
                    </Button>
                  {!isReadOnly && (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="shrink-0 px-2 text-stone-400 hover:bg-emerald-950/30 hover:text-emerald-200"
                          aria-label={`${scenario.title} 더보기`}
                        >
                          <MoreVertical className="h-4 w-4" />
                          <span className="sr-only">더보기</span>
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent
                        align="end"
                        className="bg-stone-900 border-stone-700 text-stone-200"
                      >
                        <DropdownMenuItem
                          onClick={() => handleEdit(scenario)}
                          className="cursor-pointer focus:bg-stone-800"
                        >
                          <Edit3 className="h-4 w-4 mr-2" />
                          수정
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() => handleDelete(scenario.id)}
                          className="cursor-pointer text-rose-400 focus:text-rose-300 focus:bg-rose-500/10"
                        >
                          <Trash2 className="h-4 w-4 mr-2" />
                          삭제
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )}
                </div>
                </div>
                {isExpanded && (
                  <div className="space-y-2">
                    <div className="flex justify-end">
                      <div className="w-full space-y-2 rounded-md border border-stone-700 bg-[#101711] px-3 py-2 sm:w-[320px]">
                        <div className="flex items-center justify-between text-xs text-stone-300">
                          <div className="flex items-center gap-1.5">
                            <Type className="h-3.5 w-3.5" />
                            <span>글자 크기</span>
                          </div>
                          <span className="rounded-md border border-emerald-900/70 px-2 py-0.5 font-mono text-[11px] font-medium text-emerald-300">
                            {fontScalePercent}%
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] text-stone-500">작게</span>
                          <Slider
                            value={[fontScale]}
                            min={FONT_SCALE_MIN}
                            max={FONT_SCALE_MAX}
                            step={FONT_SCALE_STEP}
                            onValueChange={(value) => {
                              const next = value[0];
                              if (typeof next === 'number') {
                                setFontScale(clampFontScale(next));
                              }
                            }}
                            aria-label="시나리오 글자 크기 조절"
                            className="flex-1 [&_.bg-secondary]:bg-stone-800 [&_.bg-primary]:bg-emerald-400 [&_.border-primary]:border-emerald-400 [&_.bg-background]:bg-[#080c09]"
                          />
                          <span className="text-[11px] text-stone-500">크게</span>
                        </div>
                      </div>
                    </div>
                    {scenario.hypothesis && (
                      <div className="text-stone-300 whitespace-pre-wrap" style={bodyTextStyle}>
                        가정: {scenario.hypothesis}
                      </div>
                    )}
                    {scenario.trigger && (
                      <div className="text-stone-300 whitespace-pre-wrap" style={bodyTextStyle}>
                        트리거: {scenario.trigger}
                      </div>
                    )}
                    {scenario.invalidation && (
                      <div className="text-stone-300 whitespace-pre-wrap" style={bodyTextStyle}>
                        무효화: {scenario.invalidation}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </CardContent>
    </Card>
  );
};
