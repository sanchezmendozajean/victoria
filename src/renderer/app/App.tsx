import { CanvasArea } from '../canvas/CanvasArea';
import { DialogHost } from '../components/DialogHost';
import { TooltipHost } from '../components/Tooltip';
import { ControlBar } from './ControlBar';
import { DocBar } from './DocBar';
import { PanelDock } from './PanelDock';
import { StatusBar } from './StatusBar';
import { TitleBar } from './TitleBar';
import { CanvasContextMenu } from './CanvasContextMenu';
import { ColorPickerDialog } from './ColorPickerDialog';
import { SpacePropertiesDialog } from './SpacePropertiesDialog';
import { ModifierDialog } from './ModifierDialog';
import { PathTextDialog } from './PathTextDialog';
import { BlendDialog } from './BlendDialog';
import { ExportDialog } from './ExportDialog';
import { PreferencesDialog } from './PreferencesDialog';
import { CustomDocumentDialog } from './CustomDocumentDialog';
import { ShortcutsDialog } from './ShortcutsDialog';
import { StartScreen } from './StartScreen';
import { TextPromptHost } from './TextPrompt';
import { useDocuments } from '../documents';
import { PrintDialog } from './PrintDialog';
import { ArrangeArtboardsDialog } from './ArrangeArtboardsDialog';
import { ShapeDialog } from './ShapeDialog';
import { TransformDialog } from './TransformDialog';
import { Toolbar } from './Toolbar';
import { useAppEffects } from './useAppEffects';
import { useSvgModeWiring } from './svgMode';
import { useDocumentLifecycle } from './useDocumentLifecycle';
import './App.css';

export function App() {
  useAppEffects();
  useSvgModeWiring();
  useDocumentLifecycle();
  const hasDocuments = useDocuments().documents.length > 0;

  return (
    <div className="vc-app">
      <TitleBar />
      <div className="vc-app__body">
        <Toolbar />
        <div className="vc-app__column">
          <div className="vc-app__middle">
            <div className="vc-app__work">
              <ControlBar />
              {hasDocuments ? (
                <>
                  <DocBar />
                  <CanvasArea />
                </>
              ) : (
                <StartScreen />
              )}
            </div>
            <PanelDock />
          </div>
        </div>
      </div>
      <StatusBar />
      <TooltipHost />
      <DialogHost />
      <TransformDialog />
      <ShapeDialog />
      <ArrangeArtboardsDialog />
      <ExportDialog />
      <PrintDialog />
      <PreferencesDialog />
      <ShortcutsDialog />
      <CustomDocumentDialog />
      <TextPromptHost />
      <PathTextDialog />
      <BlendDialog />
      <ModifierDialog />
      <ColorPickerDialog />
      <SpacePropertiesDialog />
      <CanvasContextMenu />
    </div>
  );
}
