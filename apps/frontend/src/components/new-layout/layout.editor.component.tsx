'use client';

// AutoEdit (fork addition, see AUTOEDIT.md)
import { EditorComponent } from '@gitroom/frontend/components/autoedit/editor.component';

export const EditorLayoutComponent = () => {
  return (
    <div
      id="autoedit-editor"
      className="bg-newBgColorInner p-[20px] flex flex-1 min-w-0 flex-col gap-[15px] transition-all"
    >
      {/* The layout's rounded frame is overflow:hidden, which stops the selection
          bar from sticking to the window; clip looks the same and lets it stick. */}
      <style>{'.blurMe:has(#autoedit-editor){overflow:clip}'}</style>
      <EditorComponent />
    </div>
  );
};
