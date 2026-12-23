// AutoEdit (fork addition, see AUTOEDIT.md): the video editor page.
import { Suspense } from 'react';
import { Metadata } from 'next';
import { EditorLayoutComponent } from '@gitroom/frontend/components/new-layout/layout.editor.component';
import { isGeneralServerSide } from '@gitroom/helpers/utils/is.general.server.side';

export const metadata: Metadata = {
  title: `${isGeneralServerSide() ? 'Postiz' : 'Gitroom'} Editor`,
  description: '',
};

export default async function Page() {
  return (
    <Suspense>
      <EditorLayoutComponent />
    </Suspense>
  );
}
