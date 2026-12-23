import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";
import { parseAnyQuestionBankImport } from "../lib/importExport";
import { normalizeTags } from "../lib/tags";
import { loadLocalMasteryMap, saveLocalMasteryMap } from "../lib/localState";
import { buildMasteryMap, mergeProgressItem, nextMasteryProgressItem, nextProgressItem } from "../lib/progress";
import { supabaseRest } from "../lib/supabaseRest";
import { getErrorMessage } from "../lib/errorMessage";
import { reorderChapters as reorderChapterItems, reorderQuestions as reorderQuestionItems } from "../lib/reorder";
import type { Chapter, Favorite, MasteryStatus, PortableQuestionBank, Progress, PublicQuestion, Question } from "../types";

type BankState = {
  chapters: Chapter[];
  questions: Question[];
  favorites: Favorite[];
  progress: Progress[];
  publicQuestions: PublicQuestion[];
};

const emptyState: BankState = { chapters: [], questions: [], favorites: [], progress: [], publicQuestions: [] };

function requireClient() {
  if (!supabase) throw new Error("Supabase 环境变量未配置");
  return supabase;
}

function isMissingPublicQuestionsTable(error: unknown) {
  if (!error || typeof error !== "object") return false;
  const message = "message" in error ? String((error as { message?: unknown }).message) : "";
  const code = "code" in error ? String((error as { code?: unknown }).code) : "";
  return code === "42P01" || message.includes("public_questions");
}

function isMissingMasteryColumn(error: unknown) {
  if (!error || typeof error !== "object") return false;
  const message = "message" in error ? String((error as { message?: unknown }).message).toLowerCase() : "";
  const code = "code" in error ? String((error as { code?: unknown }).code) : "";
  return code === "42703" || code === "PGRST204" || message.includes("mastery");
}

export function useQuestionBank(user: User | null) {
  const [state, setState] = useState<BankState>(emptyState);
  const [localMastery, setLocalMastery] = useState<Record<string, MasteryStatus>>(loadLocalMasteryMap);
  const [loading, setLoading] = useState(false);
  const [publicLoading, setPublicLoading] = useState(false);
  const [publicLoaded, setPublicLoaded] = useState(false);
  const publicLoadedRef = useRef(false);
  const [message, setMessage] = useState("");

  const loadPublicQuestions = useCallback(async (force = false) => {
    if (!user) return;
    if (publicLoadedRef.current && !force) return;

    setPublicLoading(true);
    try {
      const client = requireClient();
      const result = await client
        .from("public_questions")
        .select("*")
        .order("created_at", { ascending: false });

      if (result.error) {
        if (isMissingPublicQuestionsTable(result.error)) {
          setState((current) => ({ ...current, publicQuestions: [] }));
          setMessage("公共题库表还未创建。请先在 Supabase SQL Editor 执行 public_questions 迁移 SQL。");
          publicLoadedRef.current = true;
          setPublicLoaded(true);
          return;
        }
        throw result.error;
      }

      setState((current) => ({
        ...current,
        publicQuestions: (result.data || []) as PublicQuestion[],
      }));
      publicLoadedRef.current = true;
      setPublicLoaded(true);
    } catch (error) {
      setMessage(getErrorMessage(error, "加载公共题库失败"));
    } finally {
      setPublicLoading(false);
    }
  }, [user]);

  const refresh = useCallback(async () => {
    if (!user) {
      setState(emptyState);
      publicLoadedRef.current = false;
      setPublicLoaded(false);
      return;
    }
    setLoading(true);
    setMessage("");
    try {
      const client = requireClient();
      const [chapters, questions, favorites, progress] = await Promise.all([
        client.from("chapters").select("*").order("sort_order").order("created_at"),
        client.from("questions").select("*").order("sort_order").order("created_at"),
        client.from("favorites").select("*"),
        client.from("study_progress").select("*"),
      ]);

      for (const result of [chapters, questions, favorites, progress]) {
        if (result.error) throw result.error;
      }

      setState((current) => ({
        chapters: (chapters.data || []) as Chapter[],
        questions: (questions.data || []) as Question[],
        favorites: (favorites.data || []) as Favorite[],
        progress: (progress.data || []) as Progress[],
        publicQuestions: current.publicQuestions,
      }));

      if (publicLoadedRef.current) {
        await loadPublicQuestions(true);
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "加载题库失败");
    } finally {
      setLoading(false);
    }
  }, [loadPublicQuestions, user]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const favoriteIds = useMemo(() => new Set(state.favorites.map((item) => item.question_id)), [state.favorites]);
  const masteryMap = useMemo(() => buildMasteryMap(state.progress, localMastery), [localMastery, state.progress]);

  const createChapter = useCallback(async (title: string) => {
    const trimmed = title.trim();
    if (!trimmed || !user) return;
    const client = requireClient();
    const nextOrder = state.chapters.reduce((max, entry) => Math.max(max, entry.sort_order), 0) + 1;
    const { data, error } = await client
      .from("chapters")
      .insert({
        user_id: user.id,
        title: trimmed,
        sort_order: nextOrder,
      })
      .select()
      .single();
    if (error) throw error;
    if (data) {
      setState((current) => ({
        ...current,
        chapters: [...current.chapters, data as Chapter],
      }));
    } else {
      await refresh();
    }
  }, [refresh, state.chapters, user]);

  const updateChapter = useCallback(async (chapterId: string, title: string) => {
    const client = requireClient();
    const { data, error } = await client
      .from("chapters")
      .update({ title: title.trim() })
      .eq("id", chapterId)
      .select()
      .single();
    if (error) throw error;
    if (data) {
      const updated = data as Chapter;
      setState((current) => ({
        ...current,
        chapters: current.chapters.map((chapter) => (chapter.id === updated.id ? updated : chapter)),
      }));
    } else {
      await refresh();
    }
  }, [refresh]);

  const deleteChapter = useCallback(async (chapterId: string) => {
    const client = requireClient();
    const { error } = await client.from("chapters").delete().eq("id", chapterId);
    if (error) throw error;
    setState((current) => {
      const removedQuestionIds = new Set(
        current.questions.filter((question) => question.chapter_id === chapterId).map((question) => question.id),
      );
      return {
        ...current,
        chapters: current.chapters.filter((chapter) => chapter.id !== chapterId),
        questions: current.questions.filter((question) => question.chapter_id !== chapterId),
        favorites: current.favorites.filter((favorite) => !removedQuestionIds.has(favorite.question_id)),
        progress: current.progress.filter((item) => !removedQuestionIds.has(item.question_id)),
      };
    });
  }, []);

  const upsertQuestion = useCallback(async (input: {
    id?: string;
    chapter_id: string;
    question: string;
    answer: string;
    key_points?: string;
    notes?: string;
    tags?: string[];
  }) => {
    if (!user) return;
    const chapterQuestions = state.questions.filter((item) => item.chapter_id === input.chapter_id);
    const nextOrder = chapterQuestions.reduce((max, item) => Math.max(max, item.sort_order), 0) + 1;
    const existing = input.id ? state.questions.find((item) => item.id === input.id) : undefined;
    const keyPoints = input.key_points !== undefined ? input.key_points.trim() : existing?.key_points || "";
    const notes = input.notes !== undefined ? input.notes.trim() : existing?.notes || "";
    const tags = input.tags !== undefined ? normalizeTags(input.tags) : normalizeTags(existing?.tags);
    const payload = {
      user_id: user.id,
      chapter_id: input.chapter_id,
      question: input.question.trim(),
      answer: input.answer.trim(),
      key_points: keyPoints,
      notes,
      tags,
      sort_order: nextOrder,
    };

    if (input.id) {
      const [savedQuestion] = await supabaseRest<Question[]>(`/rest/v1/questions?id=eq.${encodeURIComponent(input.id)}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Prefer: "return=representation",
        },
        body: JSON.stringify({
          chapter_id: input.chapter_id,
          question: payload.question,
          answer: payload.answer,
          key_points: payload.key_points,
          notes: payload.notes,
          tags: payload.tags,
        }),
      });

      if (!savedQuestion) {
        throw new Error("题目保存失败，请稍后重试。");
      }

      setState((current) => ({
        ...current,
        questions: current.questions.map((question) => (question.id === savedQuestion.id ? savedQuestion : question)),
      }));
      return;
    }

    const [savedQuestion] = await supabaseRest<Question[]>("/rest/v1/questions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Prefer: "return=representation",
      },
      body: JSON.stringify(payload),
    });

    if (!savedQuestion) {
      throw new Error("题目保存失败，请稍后重试。");
    }

    setState((current) => ({
      ...current,
      questions: [...current.questions, savedQuestion],
    }));
  }, [state.questions, user]);

  const deleteQuestion = useCallback(async (questionId: string) => {
    const client = requireClient();
    const { error } = await client.from("questions").delete().eq("id", questionId);
    if (error) throw error;
    setState((current) => ({
      ...current,
      questions: current.questions.filter((question) => question.id !== questionId),
      favorites: current.favorites.filter((favorite) => favorite.question_id !== questionId),
      progress: current.progress.filter((item) => item.question_id !== questionId),
    }));
  }, []);

  const reorderChapters = useCallback(async (activeId: string, overId: string) => {
    if (!user || activeId === overId) return;

    const previousChapters = state.chapters;
    const chapters = reorderChapterItems(previousChapters, activeId, overId);
    if (chapters === previousChapters) return;

    const previousById = new Map(previousChapters.map((chapter) => [chapter.id, chapter]));
    const changed = chapters.filter((chapter) => {
      const prev = previousById.get(chapter.id);
      return !prev || prev.sort_order !== chapter.sort_order || prev.title !== chapter.title;
    });
    if (!changed.length) return;

    setMessage("");
    setState((current) => ({ ...current, chapters }));

    try {
      await supabaseRest<Chapter[]>("/rest/v1/chapters?on_conflict=id", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Prefer: "resolution=merge-duplicates,return=minimal",
        },
        body: JSON.stringify(
          changed.map((chapter) => ({
            id: chapter.id,
            user_id: user.id,
            title: chapter.title,
            sort_order: chapter.sort_order,
          })),
        ),
      });
    } catch (error) {
      await refresh();
      const message = getErrorMessage(error, "章节顺序保存失败，请稍后重试。");
      setMessage(message);
      throw new Error(message);
    }
  }, [refresh, state.chapters, user]);

  const reorderQuestions = useCallback(async (chapterId: string, activeId: string, overId: string) => {
    if (!user || activeId === overId) return;

    const chapterQuestions = state.questions
      .filter((question) => question.chapter_id === chapterId)
      .sort((a, b) => a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at));
    const reordered = reorderQuestionItems(chapterQuestions, activeId, overId);
    if (reordered === chapterQuestions) return;

    const previousById = new Map(chapterQuestions.map((question) => [question.id, question]));
    const changed = reordered.filter((question) => {
      const prev = previousById.get(question.id);
      return !prev || prev.sort_order !== question.sort_order;
    });
    if (!changed.length) return;

    const previousQuestions = state.questions;
    const byId = new Map(reordered.map((question) => [question.id, question]));
    const questions = previousQuestions
      .map((question) => byId.get(question.id) || question)
      .sort((a, b) => a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at));

    setMessage("");
    setState((current) => ({ ...current, questions }));

    try {
      await supabaseRest<Question[]>("/rest/v1/questions?on_conflict=id", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Prefer: "resolution=merge-duplicates,return=minimal",
        },
        body: JSON.stringify(
          changed.map((question) => ({
            id: question.id,
            user_id: user.id,
            chapter_id: question.chapter_id,
            question: question.question,
            answer: question.answer,
            sort_order: question.sort_order,
          })),
        ),
      });
    } catch (error) {
      await refresh();
      const message = getErrorMessage(error, "题目顺序保存失败，请稍后重试。");
      setMessage(message);
      throw new Error(message);
    }
  }, [refresh, state.questions, user]);

  const toggleFavorite = useCallback(async (questionId: string) => {
    if (!user) return;

    const wasFavorite = favoriteIds.has(questionId);
    const previousFavorites = state.favorites;
    const optimisticFavorites = wasFavorite
      ? previousFavorites.filter((favorite) => favorite.question_id !== questionId)
      : [
          ...previousFavorites,
          {
            user_id: user.id,
            question_id: questionId,
            created_at: new Date().toISOString(),
          },
        ];

    setMessage("");
    setState((current) => ({ ...current, favorites: optimisticFavorites }));

    try {
      if (wasFavorite) {
        await supabaseRest<null>(`/rest/v1/favorites?question_id=eq.${encodeURIComponent(questionId)}`, {
          method: "DELETE",
        });
      } else {
        await supabaseRest<Favorite[]>("/rest/v1/favorites", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Prefer: "return=representation",
          },
          body: JSON.stringify({
            user_id: user.id,
            question_id: questionId,
          }),
        });
      }
    } catch (error) {
      setState((current) => ({ ...current, favorites: previousFavorites }));
      const message = getErrorMessage(error, "收藏操作失败，请稍后重试。");
      setMessage(message);
      throw new Error(message);
    }
  }, [favoriteIds, state.favorites, user]);

  const recordView = useCallback(async (questionId: string) => {
    if (!user) return;
    const previousProgress = state.progress;
    const progressItem = nextProgressItem(previousProgress, user.id, questionId, new Date().toISOString());
    const { mastery: _omitMastery, ...basePayload } = progressItem;

    setMessage("");
    setState((current) => ({
      ...current,
      progress: mergeProgressItem(current.progress, nextProgressItem(current.progress, user.id, questionId, progressItem.last_viewed_at)),
    }));

    try {
      const [savedProgress] = await supabaseRest<Progress[]>("/rest/v1/study_progress?on_conflict=user_id,question_id", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Prefer: "resolution=merge-duplicates,return=representation",
        },
        body: JSON.stringify(basePayload),
      });

      if (savedProgress) {
        setState((current) => ({
          ...current,
          progress: mergeProgressItem(current.progress, savedProgress),
        }));
      }
    } catch (error) {
      setState((current) => ({ ...current, progress: previousProgress }));
      const message = getErrorMessage(error, "刷题进度保存失败，请稍后重试。");
      setMessage(message);
      throw new Error(message);
    }
  }, [state.progress, user]);

  const setMastery = useCallback(async (questionId: string, mastery: MasteryStatus) => {
    if (!user) return;
    const previousProgress = state.progress;
    const previousLocalMastery = localMastery;
    const nextLocalMastery = { ...previousLocalMastery, [questionId]: mastery };
    const progressItem = nextMasteryProgressItem(
      previousProgress,
      user.id,
      questionId,
      mastery,
      new Date().toISOString(),
    );

    setMessage("");
    setLocalMastery(nextLocalMastery);
    saveLocalMasteryMap(nextLocalMastery);
    setState((current) => ({
      ...current,
      progress: mergeProgressItem(current.progress, progressItem),
    }));

    try {
      const [savedProgress] = await supabaseRest<Progress[]>("/rest/v1/study_progress?on_conflict=user_id,question_id", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Prefer: "resolution=merge-duplicates,return=representation",
        },
        body: JSON.stringify(progressItem),
      });

      if (savedProgress) {
        setState((current) => ({
          ...current,
          progress: mergeProgressItem(current.progress, { ...savedProgress, mastery: savedProgress.mastery || mastery }),
        }));
      }
    } catch (error) {
      if (isMissingMasteryColumn(error)) {
        const { mastery: _omitMastery, ...basePayload } = progressItem;
        try {
          await supabaseRest<Progress[]>("/rest/v1/study_progress?on_conflict=user_id,question_id", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Prefer: "resolution=merge-duplicates,return=minimal",
            },
            body: JSON.stringify(basePayload),
          });
        } catch {
          // Local mastery remains saved even if fallback progress write fails.
        }
        return;
      }

      setLocalMastery(previousLocalMastery);
      saveLocalMasteryMap(previousLocalMastery);
      setState((current) => ({ ...current, progress: previousProgress }));
      const message = getErrorMessage(error, "掌握状态保存失败，请稍后重试。");
      setMessage(message);
      throw new Error(message);
    }
  }, [localMastery, state.progress, user]);

  const importBank = useCallback(async (rawInput: string) => {
    if (!user) return;
    const bank: PortableQuestionBank = parseAnyQuestionBankImport(rawInput);
    const client = requireClient();
    const existingChapterByTitle = new Map(state.chapters.map((chapter) => [chapter.title, chapter]));
    let maxChapterOrder = state.chapters.reduce((max, entry) => Math.max(max, entry.sort_order), 0);
    const favoriteRows: Array<{ user_id: string; question_id: string }> = [];
    const progressRows: Array<{
      user_id: string;
      question_id: string;
      viewed_count: number;
      last_viewed_at: string;
      mastery: MasteryStatus;
    }> = [];
    const importedMastery: Record<string, MasteryStatus> = {};
    const nowIso = new Date().toISOString();

    for (const chapter of bank.chapters) {
      let targetChapter = existingChapterByTitle.get(chapter.title);
      if (!targetChapter) {
        maxChapterOrder += 1;
        const { data, error } = await client
          .from("chapters")
          .upsert(
            { user_id: user.id, title: chapter.title, sort_order: chapter.sort_order || maxChapterOrder },
            { onConflict: "user_id,title" },
          )
          .select()
          .single();
        if (error) throw error;
        targetChapter = data as Chapter;
        existingChapterByTitle.set(targetChapter.title, targetChapter);
      }

      const related = bank.questions.filter((question) => question.chapterTitle === chapter.title);
      if (related.length) {
        const { data: savedRows, error: questionError } = await client
          .from("questions")
          .upsert(
            related.map((question) => ({
              user_id: user.id,
              chapter_id: targetChapter!.id,
              question: question.question,
              answer: question.answer,
              key_points: question.key_points || "",
              notes: question.notes || "",
              tags: normalizeTags(question.tags),
              sort_order: question.sort_order,
            })),
            { onConflict: "user_id,chapter_id,question" },
          )
          .select("id, question");
        if (questionError) throw questionError;

        const idByQuestion = new Map(
          ((savedRows || []) as Array<{ id: string; question: string }>).map((row) => [row.question, row.id]),
        );

        for (const question of related) {
          const questionId = idByQuestion.get(question.question);
          if (!questionId) continue;

          if (question.favorited) {
            favoriteRows.push({ user_id: user.id, question_id: questionId });
          }

          if (question.mastery && question.mastery !== "unseen") {
            progressRows.push({
              user_id: user.id,
              question_id: questionId,
              viewed_count: Math.max(1, question.viewed_count || 1),
              last_viewed_at: nowIso,
              mastery: question.mastery,
            });
            importedMastery[questionId] = question.mastery;
          } else if (question.viewed_count && question.viewed_count > 0) {
            progressRows.push({
              user_id: user.id,
              question_id: questionId,
              viewed_count: question.viewed_count,
              last_viewed_at: nowIso,
              mastery: "unseen",
            });
          }
        }
      }
    }

    if (favoriteRows.length) {
      const { error: favError } = await client
        .from("favorites")
        .upsert(favoriteRows, { onConflict: "user_id,question_id" });
      if (favError) throw favError;
    }

    if (progressRows.length) {
      const { error: progError } = await client
        .from("study_progress")
        .upsert(progressRows, { onConflict: "user_id,question_id" });
      if (progError && !isMissingMasteryColumn(progError)) throw progError;

      if (Object.keys(importedMastery).length) {
        const mergedLocal = { ...localMastery, ...importedMastery };
        setLocalMastery(mergedLocal);
        saveLocalMasteryMap(mergedLocal);
      }
    }

    await refresh();
  }, [localMastery, refresh, state.chapters, user]);

  const publishQuestion = useCallback(async (questionId: string) => {
    if (!user) return;
    const question = state.questions.find((item) => item.id === questionId);
    if (!question) throw new Error("题目不存在");
    const chapter = state.chapters.find((item) => item.id === question.chapter_id);
    if (!chapter) throw new Error("章节不存在");
    const [published] = await supabaseRest<PublicQuestion[]>(
      "/rest/v1/public_questions?on_conflict=owner_id,source_question_id",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Prefer: "resolution=merge-duplicates,return=representation",
        },
        body: JSON.stringify({
          owner_id: user.id,
          source_question_id: question.id,
          chapter_title: chapter.title,
          question: question.question,
          answer: question.answer,
          key_points: question.key_points || "",
          tags: normalizeTags(question.tags),
        }),
      },
    );
    if (published) {
      setState((current) => ({
        ...current,
        publicQuestions: [
          published,
          ...current.publicQuestions.filter((item) => item.id !== published.id),
        ],
      }));
    } else {
      await loadPublicQuestions(true);
    }
  }, [loadPublicQuestions, state.chapters, state.questions, user]);

  const deletePublicQuestion = useCallback(async (publicQuestionId: string) => {
    await supabaseRest<null>(`/rest/v1/public_questions?id=eq.${encodeURIComponent(publicQuestionId)}`, {
      method: "DELETE",
    });
    setState((current) => ({
      ...current,
      publicQuestions: current.publicQuestions.filter((item) => item.id !== publicQuestionId),
    }));
  }, []);

  const addPublicQuestionToMine = useCallback(async (publicQuestionId: string) => {
    if (!user) return;
    const item = state.publicQuestions.find((question) => question.id === publicQuestionId);
    if (!item) throw new Error("公共题目不存在");
    const client = requireClient();

    let chapter = state.chapters.find((entry) => entry.title === item.chapter_title);
    if (!chapter) {
      const { data: existingChapter, error: lookupError } = await client
        .from("chapters")
        .select("*")
        .eq("user_id", user.id)
        .eq("title", item.chapter_title)
        .maybeSingle();
      if (lookupError) throw lookupError;

      if (existingChapter) {
        chapter = existingChapter as Chapter;
      } else {
        const nextChapterOrder =
          state.chapters.reduce((max, entry) => Math.max(max, entry.sort_order), 0) + 1;
        const { data: createdChapter, error: chapterError } = await client
          .from("chapters")
          .insert({
            user_id: user.id,
            title: item.chapter_title,
            sort_order: nextChapterOrder,
          })
          .select()
          .single();
        if (chapterError) throw chapterError;
        chapter = createdChapter as Chapter;
      }
    }

    const chapterQuestions = state.questions.filter((question) => question.chapter_id === chapter.id);
    const existingQuestion = chapterQuestions.find((question) => question.question === item.question);
    const nextQuestionOrder = existingQuestion
      ? existingQuestion.sort_order
      : chapterQuestions.reduce((max, entry) => Math.max(max, entry.sort_order), 0) + 1;

    const { error: questionError } = await client.from("questions").upsert({
      user_id: user.id,
      chapter_id: chapter.id,
      question: item.question,
      answer: item.answer,
      key_points: item.key_points || "",
      tags: normalizeTags(item.tags),
      sort_order: nextQuestionOrder,
    }, { onConflict: "user_id,chapter_id,question" });
    if (questionError) throw questionError;
    await refresh();
  }, [refresh, state.chapters, state.publicQuestions, state.questions, user]);

  return {
    ...state,
    favoriteIds,
    masteryMap,
    loading,
    publicLoading,
    publicLoaded,
    message,
    refresh,
    loadPublicQuestions,
    createChapter,
    updateChapter,
    deleteChapter,
    upsertQuestion,
    deleteQuestion,
    reorderChapters,
    reorderQuestions,
    toggleFavorite,
    recordView,
    setMastery,
    importBank,
    publishQuestion,
    deletePublicQuestion,
    addPublicQuestionToMine,
  };
}
