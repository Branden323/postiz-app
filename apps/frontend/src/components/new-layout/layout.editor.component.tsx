'use client';

// AutoEdit (fork addition, see AUTOEDIT.md)
import { EditorComponent } from '@gitroom/frontend/components/autoedit/editor.component';

export const EditorLayoutComponent = () => {
  return (
    <div className="bg-newBgColorInner p-[20px] flex flex-1 flex-col gap-[15px] transition-all">
      <EditorComponent />
    </div>
  );
};
