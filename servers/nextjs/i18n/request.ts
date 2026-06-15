import { getRequestConfig } from "next-intl/server";

// 固定使用中文，无需 URL 路由切换
export default getRequestConfig(async () => {
  return {
    locale: "zh",
    messages: (await import("../messages/zh.json")).default,
  };
});
