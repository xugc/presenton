"use client";

import React, { useEffect, useState, useCallback } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { useDispatch } from "react-redux";
import { Loader2, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { notify } from "@/components/ui/sonner";
import { OverlayLoader } from "@/components/ui/overlay-loader";
import { setPresentationId, setOutlines } from "@/store/slices/presentationGeneration";
import { PresentationGenerationApi } from "@/app/(presentation-generator)/services/api/presentation-generation";
import { getCustomTemplateDetails } from "@/app/hooks/useCustomTemplates";
import { TemplateLayoutsWithSettings } from "@/app/presentation-templates/utils";
import TemplateSelection from "@/app/(presentation-generator)/outline/components/TemplateSelection";
import { getApiUrl } from "@/utils/api";

/**
 * 解码大纲参数
 * 支持 base64(encodeURIComponent(JSON)) 和 直接 JSON 两种格式
 */
function parseOutlines(param: string): { content: string }[] | null {
  // URL 传参时 base64 里的 + 会被浏览器替换成空格，需要还原
  const base64Candidates = [param, param.replace(/ /g, "+")];

  for (const candidate of base64Candidates) {
    try {
      const decoded = decodeURIComponent(escape(atob(candidate)));
      const parsed = JSON.parse(decoded);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    } catch {
      // ignore
    }
  }

  // 兜底：尝试直接 JSON 解析（param 本身就是 JSON 字符串时）
  try {
    const parsed = JSON.parse(param);
    if (Array.isArray(parsed) && parsed.length > 0) return parsed;
  } catch {
    // ignore
  }

  return null;
}

export default function EmbedTemplateContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const dispatch = useDispatch();

  const [userId, setUserId] = useState<string | null>(null);
  const [localOutlines, setLocalOutlines] = useState<{ content: string }[]>([]);
  const [presentationId, setPresentationIdLocal] = useState<string | null>(null);
  const [selectedTemplate, setSelectedTemplate] = useState<
    TemplateLayoutsWithSettings | string | null
  >(null);

  const [authReady, setAuthReady] = useState(false);
  const [initLoading, setInitLoading] = useState(true);
  const [initError, setInitError] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [generatingMessage, setGeneratingMessage] = useState("");

  // Auto-login: check auth status and login with URL params or env-var defaults
  useEffect(() => {
    const doAutoLogin = async () => {
      try {
        const statusRes = await fetch(getApiUrl("/api/v1/auth/status"), {
          credentials: "include",
        });
        if (statusRes.ok) {
          const status = await statusRes.json();
          if (status.authenticated) {
            setAuthReady(true);
            return;
          }
        }
      } catch {
        // ignore — proceed to login attempt
      }

      // Not authenticated: try to login
      const usernameParam = searchParams.get("username");
      const passwordParam = searchParams.get("password");

      try {
        let loginRes: Response;
        if (usernameParam && passwordParam) {
          // Direct login with credentials from URL params
          loginRes = await fetch(getApiUrl("/api/v1/auth/login"), {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "include",
            body: JSON.stringify({ username: usernameParam, password: passwordParam }),
          });
        } else {
          // Use server-side env-var defaults (AUTH_USERNAME / AUTH_PASSWORD)
          loginRes = await fetch("/api/embed-auto-login", {
            method: "POST",
            credentials: "include",
          });
        }

        if (!loginRes.ok) {
          const err = await loginRes.json().catch(() => ({ error: "登录失败" }));
          setInitError(`自动登录失败：${err.error || loginRes.statusText}`);
          setInitLoading(false);
          return;
        }
      } catch (e) {
        setInitError(`自动登录失败：${String(e)}`);
        setInitLoading(false);
        return;
      }

      setAuthReady(true);
    };

    doAutoLogin();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!authReady) return;

    const userIdParam = searchParams.get("user_id");
    const outlinesParam = searchParams.get("outlines");

    if (!outlinesParam) {
      setInitError("缺少 outlines 参数，请在 URL 中传入 ?outlines=<base64编码的JSON大纲数组>");
      setInitLoading(false);
      return;
    }

    const parsedOutlines = parseOutlines(outlinesParam);
    if (!parsedOutlines) {
      setInitError(
        "outlines 参数解析失败。请传入 base64 编码的 JSON 数组，格式：[{\"content\": \"幻灯片内容\"}, ...]"
      );
      setInitLoading(false);
      return;
    }

    setUserId(userIdParam);
    setLocalOutlines(parsedOutlines);

    // 根据大纲内容创建演示文稿记录（仅建立 ID，不触发 AI 大纲生成）
    const content = parsedOutlines.map((o) => o.content).join("\n");
    PresentationGenerationApi.createPresentation({
      content,
      n_slides: parsedOutlines.length,
      language: "Chinese",
    })
      .then((presentation) => {
        const pid = presentation.id;
        setPresentationIdLocal(pid);
        // 将 presentation_id 和外部大纲预填入 Redux
        // 由于 outlines 已有内容，SSE 流式大纲生成钩子不会触发
        dispatch(setPresentationId(pid));
        dispatch(setOutlines(parsedOutlines));
        setInitLoading(false);
      })
      .catch((err) => {
        setInitError("初始化演示文稿失败：" + (err?.message || "未知错误，请检查服务是否正常运行"));
        setInitLoading(false);
      });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authReady]);

  const handleGenerate = useCallback(async () => {
    if (!selectedTemplate) {
      notify.warning("请先选择模板", "请先在下方选择一个模板，再点击生成");
      return;
    }
    if (!presentationId) {
      notify.error("初始化未完成", "演示文稿尚未初始化，请刷新重试");
      return;
    }

    setGenerating(true);
    setGeneratingMessage("正在准备数据...");

    try {
      let layout: any;

      if (typeof selectedTemplate === "string") {
        setGeneratingMessage("正在加载自定义模板...");
        const customTemplateDetail = await getCustomTemplateDetails(selectedTemplate);
        if (!customTemplateDetail || customTemplateDetail.layouts.length === 0) {
          notify.error("模板错误", "加载自定义模板布局失败");
          return;
        }
        setGeneratingMessage("正在生成演示数据...");
        layout = {
          name: customTemplateDetail.id,
          ordered: false,
          icon_weight: "bold",
          slides: customTemplateDetail.layouts.map((compiledLayout: any) => ({
            id: customTemplateDetail.id.startsWith("custom-")
              ? `${customTemplateDetail.id}:${compiledLayout.layoutId}`
              : `custom-${customTemplateDetail.id}:${compiledLayout.layoutId}`,
            name: compiledLayout.layoutName,
            description: compiledLayout.layoutDescription,
            templateID: customTemplateDetail.id,
            templateName: customTemplateDetail.name,
            json_schema: compiledLayout.schemaJSON,
          })),
        };
      } else {
        layout = {
          name: selectedTemplate.id,
          ordered: false,
          icon_weight: selectedTemplate.settings?.icon_weight || "bold",
          slides: selectedTemplate.layouts.map((layoutItem: any) => ({
            id: layoutItem.layoutId,
            name: layoutItem.layoutName,
            description: layoutItem.layoutDescription,
            templateID: selectedTemplate.id,
            templateName: selectedTemplate.name,
            json_schema: layoutItem.schemaJSON,
          })),
        };
      }

      setGeneratingMessage("正在生成演示文稿...");
      const response = await PresentationGenerationApi.presentationPrepare({
        presentation_id: presentationId,
        outlines: localOutlines,
        layout,
      });

      if (response) {
        router.replace(
          `/presentation?id=${presentationId}&stream=true&type=standard`
        );
      }
    } catch (error: any) {
      notify.error("生成失败", error?.message || "演示文稿生成过程中发生错误，请重试");
    } finally {
      setGenerating(false);
      setGeneratingMessage("");
    }
  }, [selectedTemplate, presentationId, localOutlines, router]);

  if (initLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <Loader2 className="w-10 h-10 animate-spin text-blue-500" />
          <p className="text-gray-500 font-syne text-sm">正在初始化，请稍候...</p>
        </div>
      </div>
    );
  }

  if (initError) {
    return (
      <div className="min-h-screen flex items-center justify-center px-6">
        <div className="text-center max-w-lg">
          <p className="text-red-500 text-base font-semibold">{initError}</p>
          <p className="text-gray-400 mt-3 text-sm">
            示例 URL：<code className="bg-gray-100 px-1 rounded text-xs">/embed?user_id=u001&amp;outlines=&lt;base64&gt;</code>
          </p>
          <p className="text-gray-400 mt-1 text-xs">
            大纲编码方式：<code className="bg-gray-100 px-1 rounded text-xs">btoa(unescape(encodeURIComponent(JSON.stringify(outlines))))</code>
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen font-syne relative">
      <OverlayLoader
        show={generating}
        text={generatingMessage}
        showProgress={generating}
        duration={30}
      />

      {/* 顶部标题栏 */}
      <div className="sticky top-0 z-50 py-5 px-6 bg-white/90 backdrop-blur border-b border-[#EDEEEF]">
        <div className="max-w-[1440px] mx-auto flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold text-[#101828] tracking-tight">
              选择演示模板
            </h1>
            <p className="text-xs text-gray-500 mt-0.5">
              共 <span className="font-semibold text-gray-700">{localOutlines.length}</span> 张幻灯片
              {userId && (
                <span className="ml-2 text-gray-400">· 用户 ID：{userId}</span>
              )}
            </p>
          </div>
        </div>
      </div>

      {/* 模板选择区域 */}
      <div className="max-w-[1440px] mx-auto px-6 py-8 pb-28">
        <TemplateSelection
          selectedTemplate={selectedTemplate}
          onSelectTemplate={setSelectedTemplate}
        />
      </div>

      {/* 固定在右下角的生成按钮 */}
      <div className="fixed bottom-6 right-6 z-50">
        <Button
          disabled={generating || !selectedTemplate}
          onClick={handleGenerate}
          className="flex items-center gap-1.5 rounded-[58px] text-sm py-3 px-6 font-semibold text-[#101323] shadow-md disabled:opacity-50 disabled:cursor-not-allowed"
          style={{
            background:
              "linear-gradient(270deg, #D5CAFC 2.4%, #E3D2EB 27.88%, #F4DCD3 69.23%, #FDE4C2 100%)",
          }}
        >
          {generating
            ? generatingMessage || "生成中..."
            : !selectedTemplate
            ? "请先选择模板"
            : "生成演示文稿"}
          <ChevronRight className="w-4 h-4" />
        </Button>
      </div>
    </div>
  );
}
