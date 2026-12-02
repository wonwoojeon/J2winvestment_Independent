import React, { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Plus, RefreshCw, Trash2, Edit3, ChevronDown, ChevronUp, MoreVertical } from 'lucide-react';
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
  open: 'text-stone-400',
  confirmed: 'text-emerald-300',
  invalidated: 'text-rose-300'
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
  const [showFontSettings, setShowFontSettings] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [expandedScenarios, setExpandedScenarios] = useState<Record<string, boolean>>({});
  const isReadOnly = Boolean(readOnly);
  const fontSettingsId = React.useId();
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
    fontSize: `${(14 * fontScale).toFixed(2)}px`,
    lineHeight: fontScale >= 1.35 ? 1.45 : 1.4
  };
  const metaTextStyle = {
    fontSize: `${(11 * fontScale).toFixed(2)}px`,
    lineHeight: 1.35
  };
  const bodyTextStyle = {
    fontSize: `${(13 * fontScale).toFixed(2)}px`,
    lineHeight: fontScale >= 1.35 ? 1.65 : 1.55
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
      <CardHeader className="space-y-0 border-b border-stone-800/70 p-3">
        <div className="flex flex-col gap-2 min-[420px]:flex-row min-[420px]:items-center min-[420px]:justify-between">
          <div className="flex min-w-0 items-center gap-2">
            <CardTitle className="break-keep text-sm font-semibold text-stone-100 sm:text-base">
              시나리오 트래커
            </CardTitle>
            <span className="whitespace-nowrap text-[11px] text-stone-500">
              총 <span className="font-mono tabular-nums text-stone-400">{scenarios.length}</span>
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-11 w-11 shrink-0 rounded-md text-stone-400 hover:bg-emerald-950/30 hover:text-emerald-200"
              aria-label="글자 크기 설정"
              aria-expanded={showFontSettings}
              aria-controls={fontSettingsId}
              title="글자 크기 설정"
              onClick={() => setShowFontSettings(prev => !prev)}
            >
              <span aria-hidden="true" className="text-sm font-semibold tracking-tight">Aa</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-11 border-stone-700 bg-[#101711] px-3 text-xs text-stone-300 hover:bg-[#142019] hover:text-emerald-200"
              onClick={loadScenarios}
              disabled={loading}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              새로고침
            </Button>
            {!isReadOnly && (
              <Button
                type="button"
                size="sm"
                className="h-11 rounded-md bg-emerald-400 px-3 text-xs font-semibold text-stone-950 hover:bg-emerald-300"
                onClick={() => {
                  setShowForm(prev => !prev);
                  if (showForm) resetForm();
                }}
              >
                <Plus className="h-3.5 w-3.5" />
                새 시나리오
              </Button>
            )}
          </div>
        </div>

        {showFontSettings && (
          <div
            id={fontSettingsId}
            className="mt-2 flex items-center gap-2 border-t border-emerald-950/70 pt-2"
          >
            <span className="shrink-0 text-[11px] text-stone-400">글자 크기</span>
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
              className="h-5 min-w-0 flex-1 sm:max-w-[180px] [&_.bg-background]:bg-[#080c09] [&_.bg-primary]:bg-emerald-400 [&_.bg-secondary]:bg-stone-800 [&_.border-primary]:border-emerald-400"
            />
            <span className="w-10 shrink-0 text-right font-mono text-[11px] tabular-nums text-emerald-300">
              {fontScalePercent}%
            </span>
          </div>
        )}
      </CardHeader>

      {showForm && !isReadOnly && (
        <CardContent className="space-y-3 border-b border-stone-800/70 p-3">
          <div className="space-y-1">
            <Label className="text-[11px] font-medium text-stone-400">제목</Label>
            <Input
              value={form.title}
              onChange={(e) => setForm(prev => ({ ...prev, title: e.target.value }))}
              className="h-9 border-stone-700 bg-[#101711] px-2.5 text-base text-white md:text-base"
              placeholder="핵심 시나리오 한 줄"
            />
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="space-y-1">
              <Label className="text-[11px] font-medium text-stone-400">가정</Label>
              <Textarea
                value={form.hypothesis}
                onChange={(e) => setForm(prev => ({ ...prev, hypothesis: e.target.value }))}
                className="min-h-[72px] border-stone-700 bg-[#101711] px-2.5 py-2 text-base text-white"
                placeholder="핵심 가정"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-[11px] font-medium text-stone-400">트리거</Label>
              <Textarea
                value={form.trigger}
                onChange={(e) => setForm(prev => ({ ...prev, trigger: e.target.value }))}
                className="min-h-[72px] border-stone-700 bg-[#101711] px-2.5 py-2 text-base text-white"
                placeholder="확인해야 할 신호"
              />
            </div>
          </div>
          <div className="space-y-1">
            <Label className="text-[11px] font-medium text-stone-400">무효화 조건</Label>
            <Textarea
              value={form.invalidation}
              onChange={(e) => setForm(prev => ({ ...prev, invalidation: e.target.value }))}
              className="min-h-[64px] border-stone-700 bg-[#101711] px-2.5 py-2 text-base text-white"
              placeholder="시나리오가 깨지는 조건"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-[11px] font-medium text-stone-400">상태</Label>
            <Select
              value={form.status}
              onValueChange={(value) => setForm(prev => ({ ...prev, status: value as ScenarioStatus }))}
            >
              <SelectTrigger className="h-9 border-stone-700 bg-[#101711] text-base text-white sm:max-w-[180px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="open">진행중</SelectItem>
                <SelectItem value="confirmed">확정</SelectItem>
                <SelectItem value="invalidated">무효</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-center gap-2 pt-1">
            <Button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="h-9 bg-emerald-600 px-3 text-xs hover:bg-emerald-700"
            >
              {saving ? '저장 중...' : editingId ? '수정 완료' : '저장'}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-9 border-stone-700 px-3 text-xs text-stone-300 hover:bg-stone-800"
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

      <CardContent className="p-0">
        {loading ? (
          <div className="flex items-center gap-2 px-3 py-5 text-xs text-stone-500">
            <RefreshCw className="h-3.5 w-3.5 animate-spin" />
            시나리오를 불러오는 중...
          </div>
        ) : scenarios.length === 0 ? (
          <div className="px-3 py-5 text-xs text-stone-500">
            아직 등록된 시나리오가 없습니다.
          </div>
        ) : (
          <div>
            <div className="hidden grid-cols-[minmax(0,1fr)_56px_112px_auto] items-center gap-3 border-b border-stone-800/70 bg-[#0a100c] px-3 py-1.5 text-[11px] font-medium text-stone-500 sm:grid">
              <span>시나리오</span>
              <span>상태</span>
              <span>작성일</span>
              <span className="text-right">관리</span>
            </div>
            <div className="divide-y divide-stone-800/70">
              {scenarios.slice(0, 5).map((scenario) => {
                const isExpanded = !!expandedScenarios[scenario.id];
                const detailsId = `scenario-details-${scenario.id}`;
                const hasDetails = Boolean(scenario.hypothesis || scenario.trigger || scenario.invalidation);
                return (
                  <div key={scenario.id} className="group">
                    <div className="flex flex-col gap-1.5 px-3 py-2 transition-colors group-hover:bg-emerald-950/10 sm:grid sm:grid-cols-[minmax(0,1fr)_56px_112px_auto] sm:items-center sm:gap-3 sm:py-1.5">
                      <div
                        className={`min-w-0 font-medium text-stone-200 ${
                          isExpanded ? 'whitespace-normal break-words' : 'truncate'
                        }`}
                        style={titleTextStyle}
                        title={scenario.title}
                      >
                        {scenario.title}
                      </div>
                      <div className="flex min-w-0 items-center justify-between gap-2 sm:contents">
                        <span
                          className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap ${statusStyles[scenario.status]}`}
                          style={metaTextStyle}
                        >
                          <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" />
                          {statusLabels[scenario.status]}
                        </span>
                        <time
                          dateTime={scenario.created_at}
                          className="ml-auto whitespace-nowrap font-mono tabular-nums text-stone-500 sm:ml-0"
                          style={metaTextStyle}
                        >
                          {formatScenarioDate(scenario.created_at)}
                        </time>
                        <div className="flex shrink-0 items-center gap-0.5 sm:justify-end">
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="h-11 w-11 shrink-0 gap-1 px-0 text-[11px] text-stone-400 hover:bg-emerald-950/30 hover:text-emerald-200 sm:h-8 sm:w-auto sm:px-2"
                            aria-label={isExpanded ? `${scenario.title} 접기` : `${scenario.title} 펼치기`}
                            aria-expanded={isExpanded}
                            aria-controls={detailsId}
                            onClick={() => toggleScenario(scenario.id)}
                          >
                            {isExpanded ? (
                              <>
                                <ChevronUp className="h-3.5 w-3.5" />
                                <span className="hidden sm:inline">접기</span>
                              </>
                            ) : (
                              <>
                                <ChevronDown className="h-3.5 w-3.5" />
                                <span className="hidden sm:inline">펼치기</span>
                              </>
                            )}
                          </Button>
                          {!isReadOnly && (
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  className="h-11 w-11 shrink-0 px-0 text-stone-400 hover:bg-emerald-950/30 hover:text-emerald-200 sm:h-8 sm:w-8"
                                  aria-label={`${scenario.title} 더보기`}
                                >
                                  <MoreVertical className="h-3.5 w-3.5" />
                                  <span className="sr-only">더보기</span>
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent
                                align="end"
                                className="border-stone-700 bg-stone-900 text-stone-200"
                              >
                                <DropdownMenuItem
                                  onClick={() => handleEdit(scenario)}
                                  className="cursor-pointer focus:bg-stone-800"
                                >
                                  <Edit3 className="mr-2 h-4 w-4" />
                                  수정
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  onClick={() => handleDelete(scenario.id)}
                                  className="cursor-pointer text-rose-400 focus:bg-rose-500/10 focus:text-rose-300"
                                >
                                  <Trash2 className="mr-2 h-4 w-4" />
                                  삭제
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          )}
                        </div>
                      </div>
                    </div>
                    {isExpanded && (
                      <div
                        id={detailsId}
                        role="region"
                        aria-label={`${scenario.title} 상세`}
                        className="border-t border-emerald-950/60 bg-[#090f0b] px-3 py-2.5"
                      >
                        {hasDetails ? (
                          <dl className="space-y-2">
                            {scenario.hypothesis && (
                              <div className="grid grid-cols-[3.25rem_minmax(0,1fr)] gap-x-2">
                                <dt className="pt-0.5 text-[11px] text-stone-500">가정</dt>
                                <dd className="whitespace-pre-wrap break-words text-stone-300" style={bodyTextStyle}>
                                  {scenario.hypothesis}
                                </dd>
                              </div>
                            )}
                            {scenario.trigger && (
                              <div className="grid grid-cols-[3.25rem_minmax(0,1fr)] gap-x-2">
                                <dt className="pt-0.5 text-[11px] text-stone-500">트리거</dt>
                                <dd className="whitespace-pre-wrap break-words text-stone-300" style={bodyTextStyle}>
                                  {scenario.trigger}
                                </dd>
                              </div>
                            )}
                            {scenario.invalidation && (
                              <div className="grid grid-cols-[3.25rem_minmax(0,1fr)] gap-x-2">
                                <dt className="pt-0.5 text-[11px] text-stone-500">무효화</dt>
                                <dd className="whitespace-pre-wrap break-words text-stone-300" style={bodyTextStyle}>
                                  {scenario.invalidation}
                                </dd>
                              </div>
                            )}
                          </dl>
                        ) : (
                          <p className="text-[11px] text-stone-500">등록된 상세 조건이 없습니다.</p>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
};
