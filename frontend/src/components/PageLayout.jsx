import React from "react";

const layouts = {
  centered: "grid min-h-dvh w-full place-items-center px-4 py-6 sm:py-8",
  content:
    "mx-auto min-h-dvh w-full max-w-[1440px] px-3 py-3 sm:px-5 sm:py-5 lg:px-8",
  workspace: "min-h-dvh w-full",
};

const PageLayout = ({
  variant = "content",
  inputBorderless = true,
  children,
}) => {
  const className = layouts[variant] || layouts.content;

  return (
    <div
      className={`${className} ${inputBorderless ? "page-inputs-borderless" : ""}`}
    >
      {children}
    </div>
  );
};

export default PageLayout;
