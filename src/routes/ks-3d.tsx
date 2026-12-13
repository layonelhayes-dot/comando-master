import { useCallback, useEffect, useRef, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import type { PointerEvent as ReactPointerEvent } from "react";
import "./ks-3d.css";
import { KS3DViewport, createPrimitiveFromPrompt } from "@/components/ksi/KS3DViewport";
import { KS3DMeshMolecularCanvas } from "@/components/ksi/KS3DMeshMolecularCanvas";
import { buildPrimitiveGeometry, type KS3DEngine, type KS3DObject } from "@/lib/ks3d/engine";
import { buildMolecularFabricationGeometry, buildNanofabricatedPrimitiveGeometry, transformMeshGeometry, validateClosedMolecularMesh, type MolecularFabricationRecipe } from "@/lib/ks3d/molecular";
import { exportSceneGLTF, exportSceneOBJ, exportSceneSTL } from "@/lib/ks3d/mesh-export";
import { parseOBJ, parseSTL } from "@/lib/ks3d/mesh-import";
import { insertTransformKeyframe, parseAnimationStore, sampleTransformKeyframes, type KS3DKeyframe } from "@/lib/ks3d/animation";
import { parseKS3DProject, serializeKS3DProject } from "@/lib/ks3d/project";
import {
  ArrowDownToLine, ArrowUpFromLine, Box, Brush, Camera, ChevronDown, CircleHelp, Undo2, Redo2, Save, Play, Pause, KeyRound,
  Focus, Grid2X2, ImagePlus, Layers3, Lightbulb, Menu, MessageSquare,
  Minus, Move, PanelLeftClose, PanelLeftOpen, Plus, Rotate3D, Send,
  Settings2, SlidersHorizontal, Sparkles, Sun, X, ZoomIn, ZoomOut,
} from "lucide-react";

export const Route = createFileRoute("/ks-3d")({ component: KS3DWorkspace });

type ChatMessage = { role: "assistant" | "user"; text: string };
type ToolName = "orbit" | "pan" | "select" | "sculpt";

function KS3DWorkspace() {
  const [chatOpen, setChatOpen] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const [molecularLabOpen, setMolecularLabOpen] = useState(false);
  const [molecularPhase, setMolecularPhase] = useState(50);
  const [molecularDensity, setMolecularDensity] = useState(42);
  const [molecularPlaying, setMolecularPlaying] = useState(false);
  const [molecularRecipe, setMolecularRecipe] = useState<MolecularFabricationRecipe>("core");
  const [molecularPreviewMode, setMolecularPreviewMode] = useState<"selected" | "fabrication">("selected");
  const [molecularResolution, setMolecularResolution] = useState(32);
  const [activeTab, setActiveTab] = useState<"Chat" | "Projetos" | "Assistente 3D">("Chat");
  const [tool, setTool] = useState<ToolName>("orbit");
  const [prompt, setPrompt] = useState("");
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [rotation, setRotation] = useState({ x: 0, y: 0 });
  const [objectCount, setObjectCount] = useState(0);
  const [lightIntensity, setLightIntensity] = useState(1);
  const [, setMaterialRevision] = useState(0);
  const [selectedObjectId, setSelectedObjectId] = useState<string | null>(null);
  const [selectedVertexIndex, setSelectedVertexIndex] = useState(0);
  const [selectedFaceIndex, setSelectedFaceIndex] = useState(0);
  const [extrudeDistance, setExtrudeDistance] = useState(1);
  const [sculptMode, setSculptMode] = useState<"inflate"|"deflate"|"smooth">("inflate");
  const [sculptRadius, setSculptRadius] = useState(0.75);
  const [sculptStrength, setSculptStrength] = useState(0.35);
  const [uvProjection, setUvProjection] = useState<"planar"|"box"|"sphere"|"cylinder">("box");
  const [animationFrames,setAnimationFrames] = useState<Record<string,KS3DKeyframe[]>>(()=>{
    if(typeof window==="undefined")return {};
    try{return parseAnimationStore(localStorage.getItem("ksi-ks3d-animation-v1"));}catch(error){console.warn("Não foi possível ler a linha do tempo KS-3D.",error);return {};}
  });
  const [timelineTime,setTimelineTime] = useState(0);
  const [timelineDuration,setTimelineDuration] = useState(5);
  const [isPlaying,setIsPlaying] = useState(false);
  const [engineStatus, setEngineStatus] = useState<"loading" | "ready" | "error">("loading");
  const handleEngineStatus = useCallback((status: "ready" | "error") => {
    setEngineStatus(status);
    if(status==="ready"&&engineRef.current){
      try{const saved=localStorage.getItem("ksi-ks3d-autosave-v1");if(saved){const project=parseKS3DProject(saved);const count=engineRef.current.importScene(project.scene);setAnimationFrames(project.animations);setTimelineDuration(project.timelineDuration);setObjectCount(count);}}
      catch(error){console.warn("Não foi possível restaurar o último rascunho KS-3D.",error);}
    }
  }, []);
  const [dragging, setDragging] = useState(false);
  const [lastPoint, setLastPoint] = useState({ x: 0, y: 0 });
  const [messages, setMessages] = useState<ChatMessage[]>([
    { role: "assistant", text: "KS-3D pronta para receber sua ideia. Descreva o objeto ou ambiente que deseja criar. O motor interno está sendo inicializado. Descreva uma primitiva para adicioná-la à cena." },
  ]);
  const viewportRef = useRef<HTMLDivElement>(null);
  const importInputRef = useRef<HTMLInputElement>(null);
  const engineRef = useRef<KS3DEngine | null>(null);
  const activePointers = useRef(new Map<number, { x: number; y: number }>());
  const previousPinchDistance = useRef<number | null>(null);
  const timelineTimeRef = useRef(0);

  useEffect(() => {
    const root = document.documentElement;
    const previous = root.style.overflow;
    root.style.overflow = "hidden";
    return () => { root.style.overflow = previous; };
  }, []);

  useEffect(() => {
    if (!molecularPlaying) return;
    const timeout = window.setTimeout(() => {
      setMolecularPlaying(false);
      setMolecularPhase(100);
    }, 5200);
    return () => window.clearTimeout(timeout);
  }, [molecularPlaying]);

  useEffect(()=>{
    try{localStorage.setItem("ksi-ks3d-animation-v1",JSON.stringify(animationFrames));}
    catch(error){console.warn("Não foi possível salvar os quadros da animação localmente.",error);}
  },[animationFrames]);
  useEffect(()=>{
    const frames=selectedObjectId?animationFrames[selectedObjectId]:undefined;
    if(!isPlaying||!selectedObjectId||!frames?.length)return;
    let request=0,start=0;
    const initialTime=timelineTimeRef.current;
    const tick=(now:number)=>{
      if(!start)start=now;
      const nextTime=(initialTime+(now-start)/1000)%Math.max(0.1,timelineDuration);
      timelineTimeRef.current=nextTime;
      setTimelineTime(nextTime);
      const transform=sampleTransformKeyframes(frames,nextTime);
      if(transform&&engineRef.current?.applyAnimationTransform(selectedObjectId,transform))setMaterialRevision(revision=>revision+1);
      request=requestAnimationFrame(tick);
    };
    request=requestAnimationFrame(tick);
    return ()=>cancelAnimationFrame(request);
  },[isPlaying,selectedObjectId,animationFrames,timelineDuration]);


  const sendPrompt = () => {
    const value = prompt.trim();
    if (!value) return;
    const engine = engineRef.current;
    if (!engine) {
      setMessages(current => [...current, { role: "user", text: value }, { role: "assistant", text: "O motor KS-3D não conseguiu inicializar. Nenhum objeto foi criado." }]);
      setPrompt("");
      return;
    }

    const primitive = createPrimitiveFromPrompt(engine, value);
    if (!primitive) {
      setMessages(current => [...current, { role: "user", text: value }, { role: "assistant", text: "Ainda não consegui interpretar a forma solicitada. A fabricação nanotecnológica automática desta versão reconhece cubo, esfera, cilindro, cone e plano. Nenhum objeto foi inserido; não vou substituir seu pedido por uma forma diferente." }]);
      setPrompt("");
      return;
    }

    try {
      const geometry = Array.from(buildNanofabricatedPrimitiveGeometry(primitive.kind));
      const created = engine.addMesh(value.slice(0, 80) || primitive.name, geometry);
      engine.removeObject(primitive.id);
      setSelectedObjectId(created.id);
      setMolecularPreviewMode("selected");
      setMolecularPhase(0);
      setMolecularPlaying(true);
      setMolecularLabOpen(true);
      setMaterialRevision(revision => revision + 1);
      setObjectCount(engine.listObjects().length);
      setMessages(current => [...current, { role: "user", text: value }, { role: "assistant", text: `Objeto convertido em malha e construído pela organização nanotecnológica simulada: ${created.name}. A animação de fragmentação e consolidação foi aberta; a malha final permanece editável na cena.` }]);
    } catch (error) {
      engine.removeObject(primitive.id);
      const message = error instanceof Error ? error.message : "Falha na fabricação nanotecnológica.";
      setMessages(current => [...current, { role: "user", text: value }, { role: "assistant", text: `Não foi possível fabricar o objeto: ${message}. Nenhum objeto foi adicionado à cena.` }]);
    }
    setObjectCount(engine.listObjects().length);
    setPrompt("");
    setActiveTab("Chat");
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (tool === "sculpt") {
      const engine=engineRef.current;
      if(!engine)return;
      let targetId=selectedObjectId;
      if(!targetId){
        targetId=engine.pickObject(event.clientX,event.clientY);
        setSelectedObjectId(targetId);
      }
      if(targetId){
        const vertex=engine.pickVertex(event.clientX,event.clientY,targetId);
        if(vertex!==null)setSelectedVertexIndex(vertex);
      }
      return;
    }
    if (tool === "select") {
      const selected = engineRef.current?.pickObject(event.clientX, event.clientY) ?? null;
      setSelectedObjectId(selected);
      setSelectedVertexIndex(0);
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    activePointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    setDragging(true);
    if (activePointers.current.size === 2) {
      const points = [...activePointers.current.values()];
      previousPinchDistance.current = Math.hypot(points[1]!.x - points[0]!.x, points[1]!.y - points[0]!.y);
    } else {
      setLastPoint({ x: event.clientX, y: event.clientY });
    }
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!activePointers.current.has(event.pointerId)) return;
    const previous = activePointers.current.get(event.pointerId)!;
    const dx = event.clientX - previous.x;
    const dy = event.clientY - previous.y;
    activePointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });

    if (activePointers.current.size >= 2) {
      const points = [...activePointers.current.values()];
      const distance = Math.hypot(points[1]!.x - points[0]!.x, points[1]!.y - points[0]!.y);
      const centerX = (points[0]!.x + points[1]!.x) / 2;
      const centerY = (points[0]!.y + points[1]!.y) / 2;
      if (previousPinchDistance.current !== null) {
        const ratio = distance / Math.max(previousPinchDistance.current, 1);
        setZoom((current) => Math.min(2.8, Math.max(0.45, current * ratio)));
        engineRef.current?.zoom(1 / Math.max(ratio, 0.01));
      }
      previousPinchDistance.current = distance;
      setPan((current) => ({ x: current.x + dx, y: current.y + dy }));
      engineRef.current?.pan(-dx * 0.01, dy * 0.01);
      setLastPoint({ x: centerX, y: centerY });
      return;
    }

    if (tool === "pan") { setPan((current) => ({ x: current.x + dx, y: current.y + dy })); engineRef.current?.pan(-dx * 0.01, dy * 0.01); }
    if (tool === "orbit") { setRotation((current) => ({ x: current.x + dy * 0.35, y: current.y + dx * 0.35 })); engineRef.current?.setCamera(dx * 0.008, dy * 0.008); }
    setLastPoint({ x: event.clientX, y: event.clientY });
  };

  const stopDragging = (event: ReactPointerEvent<HTMLDivElement>) => {
    activePointers.current.delete(event.pointerId);
    previousPinchDistance.current = null;
    setDragging(activePointers.current.size > 0);
    const remaining = [...activePointers.current.values()][0];
    if (remaining) setLastPoint(remaining);
  };
  const transformSelected = (kind: "move" | "rotate" | "scale", axis: "x" | "y" | "z", amount: number) => {
    if (!selectedObjectId || !engineRef.current) return;
    const object = engineRef.current.listObjects().find((item) => item.id === selectedObjectId);
    if (!object) { setSelectedObjectId(null); return; }
    if (kind === "move") engineRef.current.updateObject(selectedObjectId, { position: { ...object.position, [axis]: object.position[axis] + amount } });
    if (kind === "rotate") engineRef.current.updateObject(selectedObjectId, { rotation: { ...object.rotation, [axis]: object.rotation[axis] + amount } });
    if (kind === "scale") engineRef.current.updateObject(selectedObjectId, { scale: { ...object.scale, [axis]: Math.max(0.1, object.scale[axis] + amount) } });
  };

  const deleteSelected = () => {
    if (!selectedObjectId || !engineRef.current) return;
    engineRef.current.removeObject(selectedObjectId);
    setSelectedObjectId(null);
    setObjectCount(engineRef.current.listObjects().length);
  };
  const captureAnimationKeyframe = () => {
    if(!selectedObjectId||!engineRef.current)return;
    const object=engineRef.current.listObjects().find(item=>item.id===selectedObjectId);
    if(!object)return;
    const frame:KS3DKeyframe={time:Math.min(timelineDuration,Math.max(0,timelineTime)),position:{...object.position},rotation:{...object.rotation},scale:{...object.scale}};
    setAnimationFrames(current=>({...current,[selectedObjectId]:insertTransformKeyframe(current[selectedObjectId]??[],frame)}));
    setIsPlaying(false);
    setMessages(current=>[...current,{role:"assistant",text:`Quadro-chave registrado em ${frame.time.toFixed(2)}s para ${object.name}.`}]);
  };

  const applySculpt = () => {
    if(!selectedObjectId||!engineRef.current)return;
    try{
      const changed=engineRef.current.sculptBrush(selectedObjectId,selectedVertexIndex,sculptRadius,sculptStrength,sculptMode);
      if(!changed){setMessages(current=>[...current,{role:"assistant",text:"O pincel não encontrou vértices dentro do raio selecionado."}]);return;}
      setMaterialRevision(revision=>revision+1);
      setObjectCount(engineRef.current.listObjects().length);
      setMessages(current=>[...current,{role:"assistant",text:`Escultura aplicada: ${sculptMode} no vértice ${selectedVertexIndex}. A operação pode ser desfeita.`}]);
    }catch(error){
      const message=error instanceof Error?error.message:"Não foi possível aplicar o pincel.";
      setMessages(current=>[...current,{role:"assistant",text:`Falha na escultura: ${message}`}]);
    }
  };

  const subdivideSelectedMesh = () => {
    if(!selectedObjectId||!engineRef.current)return;
    try{
      if(engineRef.current.subdivideMesh(selectedObjectId,1)){
        setMaterialRevision(revision=>revision+1);
        const object=engineRef.current.listObjects().find(item=>item.id===selectedObjectId);
        setMessages(current=>[...current,{role:"assistant",text:`Malha subdividida: ${object?.geometry?.length?object.geometry.length/9:0} triângulos. As coordenadas UV foram interpoladas e a operação pode ser desfeita.`}]);
      }
    }catch(error){
      const message=error instanceof Error?error.message:"Não foi possível subdividir a malha.";
      setMessages(current=>[...current,{role:"assistant",text:`Falha na subdivisão: ${message}`}]);
    }
  };

  const generateSelectedUVs = () => {
    if(!selectedObjectId||!engineRef.current)return;
    try{
      if(engineRef.current.generateUVs(selectedObjectId,uvProjection)){
        setMaterialRevision(revision=>revision+1);
        setMessages(current=>[...current,{role:"assistant",text:`UV ${uvProjection} gerado para o objeto selecionado. As coordenadas serão preservadas no projeto e nas exportações OBJ/glTF.`}]);
      }
    }catch(error){
      const message=error instanceof Error?error.message:"Não foi possível gerar as coordenadas UV.";
      setMessages(current=>[...current,{role:"assistant",text:`Falha no mapeamento UV: ${message}`}]);
    }
  };


  const importScene = async (file?: File) => {
    const engine=engineRef.current;
    if(!file||!engine)return;
    try {
      const extension=file.name.split(".").pop()?.toLowerCase();
      if(extension==="json"){
        const project=parseKS3DProject(await file.text());
        const count=engine.importScene(project.scene);
        setAnimationFrames(project.animations);
        setTimelineDuration(project.timelineDuration);
        setObjectCount(count);setSelectedObjectId(null);
        setMessages(current=>[...current,{role:"assistant",text:`Cena KSI importada: ${count} objeto(s).`}]);
      }else if(extension==="obj"||extension==="stl"){
        const parsed=extension==="obj"?parseOBJ(await file.text()):parseSTL(await file.arrayBuffer());
        const name=file.name.replace(/\.[^.]+$/,"").slice(0,160)||"Malha importada";
        const mesh=engine.addMesh(name,parsed.geometry);
        setObjectCount(engine.listObjects().length);setSelectedObjectId(mesh.id);
        setMessages(current=>[...current,{role:"assistant",text:`Malha ${extension.toUpperCase()} importada: ${parsed.triangleCount} triângulo(s), ${parsed.geometry.length/3} vértices.`}]);
      }else throw new Error("Formato não suportado. Use JSON, OBJ ou STL.");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Não foi possível importar este arquivo.";
      setMessages(current => [...current, { role: "assistant", text: `Falha ao importar arquivo: ${message}` }]);
    } finally {
      if (importInputRef.current) importInputRef.current.value = "";
    }
  };

  const saveLocalScene = () => {
    if(!engineRef.current)return;
    try{
      localStorage.setItem("ksi-ks3d-autosave-v1",serializeKS3DProject(engineRef.current.exportScene(),animationFrames,timelineDuration));
      setMessages(current=>[...current,{role:"assistant",text:"Rascunho salvo neste dispositivo. Ele será restaurado quando o workspace KS-3D for aberto novamente neste navegador."}]);
    }catch(error){
      const message=error instanceof Error?error.message:"Armazenamento local indisponível.";
      setMessages(current=>[...current,{role:"assistant",text:`Falha ao salvar rascunho local: ${message}`}]);
    }
  };

  useEffect(()=>{
    const onKeyDown=(event:KeyboardEvent)=>{
      if(!(event.ctrlKey||event.metaKey)||event.altKey)return;
      const target=event.target as HTMLElement|null;
      if(target?.isContentEditable||target instanceof HTMLInputElement||target instanceof HTMLTextAreaElement)return;
      if(event.key.toLowerCase()==="z"){
        event.preventDefault();
        if(event.shiftKey){if(engineRef.current?.redo()){setObjectCount(engineRef.current.listObjects().length);setSelectedObjectId(null);}}
        else if(engineRef.current?.undo()){setObjectCount(engineRef.current.listObjects().length);setSelectedObjectId(null);}
      }else if(event.key.toLowerCase()==="y"){
        event.preventDefault();
        if(engineRef.current?.redo()){setObjectCount(engineRef.current.listObjects().length);setSelectedObjectId(null);}
      }else if(event.key.toLowerCase()==="s"){
        event.preventDefault();saveLocalScene();
      }
    };
    window.addEventListener("keydown",onKeyDown);
    return()=>window.removeEventListener("keydown",onKeyDown);
  }, []);

  const downloadMesh = (format: "obj" | "stl" | "gltf") => {
    const engine=engineRef.current;
    if(!engine)return;
    const objects=engine.listObjects();
    const content=format==="obj"?exportSceneOBJ(objects):format==="stl"?exportSceneSTL(objects):exportSceneGLTF(objects);
    const blob=new Blob([content],{type:format==="gltf"?"model/gltf+json":format==="obj"?"text/plain":"model/stl"});
    const url=URL.createObjectURL(blob);
    const anchor=document.createElement("a");
    anchor.href=url;
    anchor.download=`ksi-3d-scene.${format}`;
    anchor.click();
    window.setTimeout(()=>URL.revokeObjectURL(url),1000);
    setMessages(current=>[...current,{role:"assistant",text:`Cena exportada em ${format.toUpperCase()} com ${objects.length} objeto(s).`}]);
  };

  const captureViewport = () => {
    const canvas=viewportRef.current?.querySelector("canvas");
    if(!canvas){setMessages(current=>[...current,{role:"assistant",text:"O viewport ainda não está disponível para captura."}]);return;}
    try{
      canvas.toBlob(blob=>{
        if(!blob){setMessages(current=>[...current,{role:"assistant",text:"Não foi possível gerar a imagem do viewport."}]);return;}
        const url=URL.createObjectURL(blob),link=document.createElement("a");
        link.href=url;link.download="ksi-3d-viewport.png";link.click();
        window.setTimeout(()=>URL.revokeObjectURL(url),1000);
        setMessages(current=>[...current,{role:"assistant",text:"Captura do viewport salva em PNG."}]);
      },"image/png");
    }catch(error){
      const message=error instanceof Error?error.message:"Falha ao capturar o viewport.";
      setMessages(current=>[...current,{role:"assistant",text:`Falha na captura: ${message}`}]);
    }
  };

  const exportScene = () => {
    if (!engineRef.current) return;
    const blob = new Blob([serializeKS3DProject(engineRef.current.exportScene(),animationFrames,timelineDuration)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "ksi-3d-project.json";
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const fabricateMolecularObject = () => {
    const engine = engineRef.current;
    if (!engine) {
      setMessages(current => [...current, { role: "assistant", text: "O motor KS-3D ainda não está pronto para receber a nova malha." }]);
      return;
    }
    try {
      const generatedGeometry = buildMolecularFabricationGeometry(molecularRecipe, molecularResolution);
      const validation = validateClosedMolecularMesh(generatedGeometry);
      if (!validation.valid) throw new Error(`Malha gerada não passou na validação de fechamento: ${validation.boundaryEdges} bordas abertas, ${validation.nonManifoldEdges} arestas não-manifold e ${validation.degenerateTriangles} triângulos degenerados.`);
      const geometry = Array.from(generatedGeometry);
      const names: Record<MolecularFabricationRecipe, string> = {
        core: "Núcleo molecular",
        spindle: "Eixo molecular",
        turbine: "Turbina molecular",
      };
      const created = engine.addMesh(names[molecularRecipe], geometry);
      setSelectedObjectId(created.id);
      setMolecularPreviewMode("selected");
      setObjectCount(engine.listObjects().length);
      setMaterialRevision(revision => revision + 1);
      setMolecularPlaying(false);
      setMolecularPhase(100);
      setMessages(current => [...current, { role: "assistant", text: `${created.name} fabricado e validado pelo laboratório molecular (${validation.triangleCount} triângulos, resolução radial ${molecularResolution}) e inserido na cena KS-3D como malha editável.` }]);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Falha ao fabricar a geometria.";
      setMessages(current => [...current, { role: "assistant", text: `Falha na fabricação molecular: ${message}` }]);
    }
  };

  const selectedObject = selectedObjectId ? engineRef.current?.listObjects().find((item) => item.id === selectedObjectId) ?? null : null;
  const selectedColor = selectedObject ? `#${selectedObject.color.map((value) => Math.round(value * 255).toString(16).padStart(2, "0")).join("")}` : "#b8875b";
  const zoomBy = (amount: number) => { setZoom((current) => Math.min(2.8, Math.max(0.45, current + amount))); engineRef.current?.zoom(amount > 0 ? 0.88 : 1.14); };

  return (
    <main className="ks3d-shell">
      <header className="ks3d-topbar">
        <div className="ks3d-brand">
          <button className="ks3d-icon-button ks3d-menu-button" onClick={() => setMenuOpen(true)} aria-label="Abrir menu KSI" title="Menu KSI"><Menu /></button>
          <div className="ks3d-brand-mark"><Box size={19} /></div>
          <div><strong>KS-3D</strong><span>KINETIC SOLUTIONS INTERFACE</span></div>
        </div>
        <div className="ks3d-top-actions">
          <span className="ks3d-engine-status"><i /> WORKSPACE</span>
          <button className="ks3d-icon-button" title="Ajuda" aria-label="Ajuda"><CircleHelp /></button>
          <button className="ks3d-icon-button" title="Configurações" aria-label="Configurações"><Settings2 /></button>
        </div>
      </header>

      <div className="ks3d-layout">
        {chatOpen && <div className="ks3d-sidebar-frame"><aside className="ks3d-sidebar">
          <div className="ks3d-sidebar-head">
            <div><span className="ks3d-eyebrow">AMBIENTE DE CRIAÇÃO</span><h1>Workspace</h1></div>
            <button className="ks3d-icon-button" onClick={() => setChatOpen(false)} title="Recolher painel" aria-label="Recolher painel"><PanelLeftClose /></button>
          </div>
          <div className="ks3d-tabs" role="tablist" aria-label="Painel KS-3D">
            {(["Chat", "Projetos", "Assistente 3D"] as const).map((tab) => <button key={tab} role="tab" aria-selected={activeTab === tab} className={activeTab === tab ? "active" : ""} onClick={() => setActiveTab(tab)}>{tab === "Chat" ? <MessageSquare /> : tab === "Projetos" ? <Layers3 /> : <Sparkles />}{tab}</button>)}
          </div>
          {selectedObjectId && <div className="ks3d-selection-panel">
            <div><strong>Objeto selecionado</strong><div className="ks3d-object-actions"><button onClick={()=>engineRef.current?.focusObject(selectedObjectId)} title="Enquadrar objeto selecionado">Focar</button><button onClick={() => { const copy=engineRef.current?.duplicateObject(selectedObjectId); if(copy){setSelectedObjectId(copy.id);setObjectCount(engineRef.current?.listObjects().length ?? 0);} }} title="Duplicar objeto">Duplicar</button><button onClick={deleteSelected} title="Excluir objeto">Excluir</button></div></div>
            <span>Transformação rápida · unidades da cena</span>
            {selectedObject && <div className="ks3d-transform-inspector">
              <label className="ks3d-name-field">NOME DO OBJETO<input value={selectedObject.name} maxLength={160} onChange={(event)=>{if(event.target.value.trim()){engineRef.current?.updateObject(selectedObject.id,{name:event.target.value});setMaterialRevision(revision=>revision+1);}}} /></label>
              {(["position","rotation","scale"] as const).map((group)=> <div className="ks3d-vector-editor" key={group}>
                <strong>{group==="position"?"POSIÇÃO (m)":group==="rotation"?"ROTAÇÃO (rad)":"ESCALA"}</strong>
                <div>{(["x","y","z"] as const).map((axis)=><label key={axis}><span>{axis.toUpperCase()}</span><input type="number" step={group==="rotation"?"0.05":group==="scale"?"0.1":"0.1"} min={group==="scale"?"0.01":undefined} value={selectedObject[group][axis]} onChange={(event)=>{const value=Number(event.target.value);if(!Number.isFinite(value)||(group==="scale"&&(value<=0||value>10000)))return;engineRef.current?.updateObject(selectedObject.id,{[group]:{...selectedObject[group],[axis]:value}});setMaterialRevision(revision=>revision+1);}} /></label>)}</div>
              </div>)}
            </div>}

            {selectedObject && <div className="ks3d-vertex-editor">
              <strong>EDIÇÃO DIRETA DE VÉRTICES</strong>
              <label>ÍNDICE DO VÉRTICE<input type="number" min="0" max={(selectedObject.geometry?.length??buildPrimitiveGeometry(selectedObject.kind).length)/3-1} value={selectedVertexIndex} onChange={(event)=>setSelectedVertexIndex(Math.max(0,Math.min((selectedObject.geometry?.length??buildPrimitiveGeometry(selectedObject.kind).length)/3-1,Math.floor(Number(event.target.value)||0))))} /></label>
              {(["x","y","z"] as const).map((axis,axisIndex)=>{
                const geometry=selectedObject.geometry??Array.from(buildPrimitiveGeometry(selectedObject.kind));
                const vertexOffset=selectedVertexIndex*3;
                return <label key={axis}>{axis.toUpperCase()} <input type="number" step="0.01" value={geometry[vertexOffset+axisIndex]??0} onChange={(event)=>{
                  const value=Number(event.target.value);if(!Number.isFinite(value))return;
                  const current=selectedObject.geometry??Array.from(buildPrimitiveGeometry(selectedObject.kind));
                  const next={x:current[vertexOffset]??0,y:current[vertexOffset+1]??0,z:current[vertexOffset+2]??0};
                  next[axis]=value;
                  engineRef.current?.updateVertex(selectedObject.id,selectedVertexIndex,next);
                  setMaterialRevision(revision=>revision+1);
                }} /></label>;
              })}
              <span>{(selectedObject.geometry?.length??buildPrimitiveGeometry(selectedObject.kind).length)/3} vértices · malha editável</span>
            </div>}
            {selectedObject && <div className="ks3d-face-extrude">
              <strong>EXTRUSÃO DE FACE</strong>
              <label>ÍNDICE DA FACE<input type="number" min="0" max={(selectedObject.geometry?.length??buildPrimitiveGeometry(selectedObject.kind).length)/9-1} value={selectedFaceIndex} onChange={(event)=>setSelectedFaceIndex(Math.max(0,Math.min((selectedObject.geometry?.length??buildPrimitiveGeometry(selectedObject.kind).length)/9-1,Math.floor(Number(event.target.value)||0))))} /></label>
              <label>DISTÂNCIA<input type="number" min="-10000" max="10000" step="0.1" value={extrudeDistance} onChange={(event)=>setExtrudeDistance(Number(event.target.value))} /></label>
              <button disabled={!Number.isFinite(extrudeDistance)||extrudeDistance===0} onClick={()=>{if(engineRef.current?.extrudeFace(selectedObject.id,selectedFaceIndex,extrudeDistance)){setMaterialRevision(revision=>revision+1);setObjectCount(engineRef.current.listObjects().length);}}}>Extrudar face</button>
              <button onClick={subdivideSelectedMesh}>Subdividir malha ×4</button>
            </div>}
            {selectedObject && <div className="ks3d-sculpt-panel">
              <strong>ESCULTURA DIGITAL · PINCEL</strong>
              <label>MODO<select value={sculptMode} onChange={(event)=>setSculptMode(event.target.value as "inflate"|"deflate"|"smooth")}><option value="inflate">Inflar</option><option value="deflate">Rebaixar</option><option value="smooth">Suavizar</option></select></label>
              <label>RAIO <span>{sculptRadius.toFixed(2)}</span><input type="range" min="0.05" max="5" step="0.05" value={sculptRadius} onChange={(event)=>setSculptRadius(Number(event.target.value))}/></label>
              <label>FORÇA <span>{sculptStrength.toFixed(2)}</span><input type="range" min="0.05" max="1" step="0.05" value={sculptStrength} onChange={(event)=>setSculptStrength(Number(event.target.value))}/></label>
              <button onClick={applySculpt}>Aplicar pincel no vértice {selectedVertexIndex}</button>
              <span>O vértice selecionado define o centro do pincel. A operação pode ser desfeita.</span>
            </div>}
            {selectedObject && <div className="ks3d-uv-panel">
              <strong>UV MAPPING · COORDENADAS DE TEXTURA</strong>
              <label>PROJEÇÃO<select value={uvProjection} onChange={(event)=>setUvProjection(event.target.value as "planar"|"box"|"sphere"|"cylinder")}><option value="planar">Planar</option><option value="box">Box / Cúbica</option><option value="sphere">Esférica</option><option value="cylinder">Cilíndrica</option></select></label>
              <button onClick={generateSelectedUVs}>Gerar coordenadas UV</button>
              <span>{selectedObject.uv?selectedObject.uv.length/2+" coordenadas UV geradas":"Malha sem mapeamento UV"}</span>
            </div>}
            {selectedObject && <div className="ks3d-animation-panel">
              <strong>ANIMAÇÃO · QUADROS-CHAVE</strong>
              <label>DURAÇÃO <span>{timelineDuration.toFixed(1)}s</span><input type="range" min="1" max="30" step="0.5" value={timelineDuration} onChange={(event)=>setTimelineDuration(Number(event.target.value))}/></label>
              <label>LINHA DO TEMPO <span>{timelineTime.toFixed(2)}s</span><input type="range" min="0" max={timelineDuration} step="0.01" value={Math.min(timelineTime,timelineDuration)} onChange={(event)=>{const next=Number(event.target.value);timelineTimeRef.current=next;setTimelineTime(next);setIsPlaying(false);const sampled=sampleTransformKeyframes(animationFrames[selectedObject.id]??[],next);if(sampled&&engineRef.current?.applyAnimationTransform(selectedObject.id,sampled))setMaterialRevision(revision=>revision+1);}}/></label>
              <div className="ks3d-animation-actions">
                <button onClick={captureAnimationKeyframe}><KeyRound size={13}/> Registrar quadro</button>
                <button onClick={()=>setIsPlaying(value=>!value)} disabled={(animationFrames[selectedObject.id]?.length??0)<2}>{isPlaying?<Pause size={13}/>:<Play size={13}/>} {isPlaying?"Pausar":"Reproduzir"}</button>
              </div>
              <span>{animationFrames[selectedObject.id]?.length??0} quadro(s) salvo(s) neste dispositivo. A reprodução interpola posição, rotação e escala.</span>
            </div>}
            <div className="ks3d-transform-row">
              <button onClick={() => transformSelected("move", "x", -0.25)}>X−</button><button onClick={() => transformSelected("move", "x", 0.25)}>X+</button>
              <button onClick={() => transformSelected("move", "y", -0.25)}>Y−</button><button onClick={() => transformSelected("move", "y", 0.25)}>Y+</button>
              <button onClick={() => transformSelected("move", "z", -0.25)}>Z−</button><button onClick={() => transformSelected("move", "z", 0.25)}>Z+</button>
            </div>
            <div className="ks3d-transform-row">
              <button onClick={() => transformSelected("rotate", "y", -0.15)}>Girar −</button><button onClick={() => transformSelected("rotate", "y", 0.15)}>Girar +</button>
              <button onClick={() => { (["x","y","z"] as const).forEach((axis) => transformSelected("scale", axis, 0.1)); }}>Escala +</button>
              <button onClick={() => { (["x","y","z"] as const).forEach((axis) => transformSelected("scale", axis, -0.1)); }}>Escala −</button>
            </div>
            {selectedObject && <div className="ks3d-material-editor">
              <strong>MATERIAL DO OBJETO</strong>
              <div className="ks3d-material-presets">
                <button onClick={() => { engineRef.current?.updateObject(selectedObject.id,{color:[0.58,0.62,0.66],material:{metallic:0.92,roughness:0.2}}); setMaterialRevision((revision) => revision + 1); }}>Metal</button>
                <button onClick={() => { engineRef.current?.updateObject(selectedObject.id,{color:[0.72,0.42,0.24],material:{metallic:0.05,roughness:0.28}}); setMaterialRevision((revision) => revision + 1); }}>Plástico</button>
                <button onClick={() => { engineRef.current?.updateObject(selectedObject.id,{color:[0.12,0.13,0.14],material:{metallic:0,roughness:0.94}}); setMaterialRevision((revision) => revision + 1); }}>Borracha</button>
                <button onClick={() => { engineRef.current?.updateObject(selectedObject.id,{color:[0.66,0.39,0.25],material:{metallic:0,roughness:0.82}}); setMaterialRevision((revision) => revision + 1); }}>Argila</button>
              </div>
              <label>Cor base <input type="color" value={selectedColor} onChange={(event) => { const hex=event.target.value; engineRef.current?.updateObject(selectedObject.id,{color:[parseInt(hex.slice(1,3),16)/255,parseInt(hex.slice(3,5),16)/255,parseInt(hex.slice(5,7),16)/255]}); setMaterialRevision((revision) => revision + 1); }} /></label>
              <label>Metallicidade <span>{selectedObject.material.metallic.toFixed(2)}</span><input type="range" min="0" max="1" step="0.01" value={selectedObject.material.metallic} onChange={(event) => { engineRef.current?.updateObject(selectedObject.id,{material:{...selectedObject.material,metallic:Number(event.target.value)}}); setMaterialRevision((revision) => revision + 1); }} /></label>
              <label>Rugosidade <span>{selectedObject.material.roughness.toFixed(2)}</span><input type="range" min="0.04" max="1" step="0.01" value={selectedObject.material.roughness} onChange={(event) => { engineRef.current?.updateObject(selectedObject.id,{material:{...selectedObject.material,roughness:Number(event.target.value)}}); setMaterialRevision((revision) => revision + 1); }} /></label>
            </div>}
          </div>}
          {activeTab === "Chat" ? <>
            <div className="ks3d-conversation">
              {messages.map((message, index) => <article key={index} className={message.role === "user" ? "ks3d-message user" : "ks3d-message assistant"}>
                {message.role === "assistant" && <span className="ks3d-message-label"><Sparkles size={12} /> STINGER / KS-3D</span>}
                <p>{message.text}</p>
              </article>)}
            </div>
            <div className="ks3d-prompt-area">
              <div className="ks3d-prompt-tools"><button title="Adicionar imagem" aria-label="Adicionar imagem"><ImagePlus /></button><span>DESCREVA O QUE VAMOS CRIAR</span></div>
              <textarea value={prompt} onChange={(event) => setPrompt(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); sendPrompt(); } }} placeholder="Ex.: Crie um veículo futurista com..." rows={3} />
              <div className="ks3d-prompt-bottom"><span>ENTER PARA ENVIAR</span><button onClick={sendPrompt} disabled={!prompt.trim()} aria-label="Enviar solicitação"><Send size={17} /></button></div>
            </div>
          </> : activeTab === "Projetos" ? <div className="ks3d-project-objects"><div className="ks3d-object-list-head"><strong>OBJETOS DA CENA</strong><span>{engineRef.current?.listObjects().length ?? 0} itens</span></div>{(engineRef.current?.listObjects() ?? []).length===0 ? <div className="ks3d-empty-panel"><Layers3 /><strong>Cena vazia</strong><span>Crie uma primitiva pelo chat para começar a organizar sua cena.</span></div> : (engineRef.current?.listObjects() ?? []).map((object:KS3DObject)=><button key={object.id} className={selectedObjectId===object.id?"ks3d-object-row selected":"ks3d-object-row"} onClick={()=>{engineRef.current?.setSelectedObject(object.id);setSelectedObjectId(object.id);setActiveTab("Chat");}}><Box size={14}/><span><strong>{object.name}</strong><small>{object.kind.toUpperCase()}</small></span></button>)}</div> : <div className="ks3d-empty-panel"><Sparkles /><strong>Assistente 3D</strong><span>O assistente será conectado ao STINGER e aos modelos Multi-IA designados na configuração da KSI.</span></div>}
        </aside></div>}

        <section className="ks3d-stage">
          {!chatOpen && <button className="ks3d-reopen-panel" onClick={() => setChatOpen(true)} title="Abrir painel" aria-label="Abrir painel"><PanelLeftOpen /></button>}
          <div className="ks3d-viewport-head-frame">
          <div className="ks3d-viewport-head">
            <div><span className="ks3d-eyebrow">CENA ATUAL</span><strong>Projeto sem título</strong><span className="ks3d-unsaved">· Não salvo</span></div>
            <div className="ks3d-viewport-actions"><button title="Salvar rascunho neste dispositivo (Ctrl+S)" onClick={saveLocalScene}><Save/><span>Salvar</span></button><button title="Desfazer (Ctrl+Z)" disabled={!engineRef.current?.canUndo()} onClick={()=>{if(engineRef.current?.undo()){setObjectCount(engineRef.current.listObjects().length);setSelectedObjectId(null);}}}><Undo2/><span>Desfazer</span></button><button title="Refazer (Ctrl+Y)" disabled={!engineRef.current?.canRedo()} onClick={()=>{if(engineRef.current?.redo()){setObjectCount(engineRef.current.listObjects().length);setSelectedObjectId(null);}}}><Redo2/><span>Refazer</span></button><button title="Visualização em perspectiva"><Grid2X2 /> <span>Perspectiva</span><ChevronDown /></button><button title="Configurações de visualização"><SlidersHorizontal /></button></div>
          </div>
          </div>

          <div className="ks3d-viewport" ref={viewportRef} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={stopDragging} onPointerCancel={stopDragging} onWheel={(event) => zoomBy(event.deltaY < 0 ? 0.08 : -0.08)} style={{ touchAction: "none", cursor: dragging ? "grabbing" : tool === "pan" ? "grab" : "crosshair" }}>
            <KS3DViewport className="ks3d-render-surface" engineRef={engineRef} onStatusChange={handleEngineStatus} />
            {objectCount === 0 && <div className="ks3d-empty-state"><div className="ks3d-empty-cube"><Box size={34} strokeWidth={1.1} /></div><strong>Viewport vazio</strong><span>Seu próximo modelo aparecerá aqui.</span><small>ARRASTE PARA ORBITAR · PINÇA PARA ZOOM · DOIS DEDOS PARA MOVER</small></div>}
            <div className="ks3d-coordinate">X 0.00&nbsp;&nbsp; Y 0.00&nbsp;&nbsp; Z 0.00</div>
          </div>

          <div className="ks3d-camera-tools">
            <button className={tool === "orbit" ? "selected" : ""} onClick={() => setTool("orbit")} title="Orbitar câmera"><Rotate3D /></button>
            <button className={tool === "pan" ? "selected" : ""} onClick={() => setTool("pan")} title="Mover visualização"><Move /></button>
            <button className={tool === "select" ? "selected" : ""} onClick={() => setTool("select")} title="Selecionar objeto"><Focus /></button>
            <button className={tool === "sculpt" ? "selected" : ""} onClick={() => setTool("sculpt")} title="Esculpir malha: toque em um vértice para definir o centro do pincel"><Brush /></button>
            <span />
            <button onClick={() => zoomBy(0.15)} title="Aumentar zoom"><ZoomIn /></button>
            <button onClick={() => zoomBy(-0.15)} title="Diminuir zoom"><ZoomOut /></button>
            <button onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); setRotation({ x: 0, y: 0 }); engineRef.current?.resetCamera(); }} title="Redefinir câmera"><Focus /></button>
          </div>

          <div className="ks3d-bottom-tools">
            <button title="Abrir fabricação nanotecnológica" onClick={() => { setMolecularLabOpen(true); setMolecularPlaying(false); }}><Sparkles /><span>Nanofabricação</span></button>
            <button className="active" title="Cena"><Box /><span>Cena</span></button>
            <button title="Materiais" onClick={() => { setTool("select"); setChatOpen(true); setActiveTab("Chat"); }}><Layers3 /><span>Materiais</span></button>
            <button title="Iluminação" onClick={() => setLightIntensity((value) => { const next=value>=2?0:value+0.5; engineRef.current?.setLighting(next); return next; })}><Lightbulb /><span>Luz {lightIntensity.toFixed(1)}</span></button>
            <button title="Ambiente"><Sun /><span>Ambiente</span></button>
            <button title="Capturar viewport em PNG" onClick={captureViewport}><Camera /><span>Captura</span></button>
            <button title="Importar cena JSON ou malha OBJ/STL" onClick={() => importInputRef.current?.click()}><ArrowUpFromLine /><span>Importar</span></button><input ref={importInputRef} type="file" accept="application/json,.json,.obj,.stl" hidden onChange={(event) => void importScene(event.target.files?.[0])} />
            <button title="Exportar cena em JSON" onClick={exportScene}><ArrowDownToLine /><span>JSON</span></button><button title="Exportar malha Wavefront OBJ" onClick={()=>downloadMesh("obj")}><ArrowDownToLine /><span>OBJ</span></button><button title="Exportar malha STL para impressão 3D" onClick={()=>downloadMesh("stl")}><ArrowDownToLine /><span>STL</span></button><button title="Exportar cena no formato glTF 2.0" onClick={()=>downloadMesh("gltf")}><ArrowDownToLine /><span>glTF</span></button>
          </div>
          <div className="ks3d-statusbar-frame">
          <div className="ks3d-statusbar"><span><i /> {engineStatus === "ready" ? "MOTOR KS-3D ATIVO" : engineStatus === "error" ? "MOTOR KS-3D COM FALHA" : "MOTOR KS-3D INICIANDO"}</span><span>UNIDADES: METROS</span><span>OBJETOS: {objectCount}</span></div>
          </div>
        </section>
      </div>

      {molecularLabOpen && <div className="ks3d-molecular-backdrop" role="presentation">
        <div className="ks3d-molecular-lab" role="dialog" aria-modal={true} aria-labelledby="ks3d-molecular-title">
          <header className="ks3d-molecular-header">
            <div><span className="ks3d-molecular-kicker">KS-3D // R&D MODULE 01</span><h2 id="ks3d-molecular-title">Fabricação Nanotecnológica</h2><p>Organização molecular simulada · montagem de malhas 3D</p><span className="ks3d-molecular-kicker">{selectedObject ? `OBJETO: ${selectedObject.name}` : "SEM SELEÇÃO · CUBO DE DEMONSTRAÇÃO"}</span></div>
            <button className="ks3d-icon-button" onClick={() => { setMolecularPlaying(false); setMolecularLabOpen(false); }} aria-label="Fechar laboratório"><X /></button>
          </header>
          <div className="ks3d-molecular-stage"><KS3DMeshMolecularCanvas geometry={molecularPreviewMode === "fabrication" ? Array.from(buildMolecularFabricationGeometry(molecularRecipe, molecularResolution)) : selectedObject ? transformMeshGeometry(selectedObject.geometry ?? Array.from(buildPrimitiveGeometry(selectedObject.kind)), selectedObject) : Array.from(buildPrimitiveGeometry("cube"))} objectName={molecularPreviewMode === "fabrication" ? `Prévia: ${molecularRecipe}` : selectedObject?.name ?? "Cubo de demonstração"} phase={molecularPhase} density={molecularDensity} animated={molecularPlaying} /></div>
          <div className="ks3d-molecular-controls"><p className="ks3d-molecular-disclaimer">{selectedObject ? "O objeto selecionado é subdividido e, quando o limite de memória permite, convertido em fragmentos prismáticos fechados com espessura real. Filamentos e pontes visuais acompanham a fragmentação. A movimentação usa dinâmica translacional e angular aproximada, com massa por área, inércia angular estimada, velocidade, amortecimento, molas de conectividade, atração de montagem e prevenção de colisões por volumes esféricos estimados. Não equivale a um solver físico de corpos rígidos com colisão volumétrica exata. A cena original permanece intacta." : "Selecione um objeto no KS-3D para simular sua malha real. Sem seleção, é usado um cubo demonstrativo."}</p>
            <div className="ks3d-molecular-control-head"><strong>ESTADO DA MATÉRIA</strong><span>{molecularPhase < 20 ? "Fragmentação" : molecularPhase < 38 ? "Filamentos de suporte" : molecularPhase < 62 ? "Deformação" : molecularPhase < 82 ? "Reorganização" : "Consolidação"}</span></div>
            <input aria-label="Progresso da transformação molecular" type="range" min="0" max="100" value={molecularPhase} disabled={molecularPlaying} onChange={(event) => setMolecularPhase(Number(event.target.value))} />
            <div className="ks3d-molecular-phases"><button onClick={() => { setMolecularPlaying(false); setMolecularPhase(0); }}>Fragmentar</button><button onClick={() => { setMolecularPlaying(false); setMolecularPhase(25); }}>Filamentos</button><button onClick={() => { setMolecularPlaying(false); setMolecularPhase(50); }}>Deformar</button><button onClick={() => { setMolecularPlaying(false); setMolecularPhase(75); }}>Reorganizar</button><button onClick={() => { setMolecularPlaying(false); setMolecularPhase(100); }}>Consolidar</button></div>
            <label className="ks3d-molecular-density">AMPLITUDE DE DISPERSÃO <strong>{molecularDensity}</strong><input type="range" min="8" max="100" value={molecularDensity} onChange={(event) => setMolecularDensity(Number(event.target.value))} /></label>
            <div className="ks3d-molecular-control-head"><strong>FONTE DA GEOMETRIA</strong><span>{molecularPreviewMode === "selected" ? "OBJETO DA CENA" : "PRÉVIA FABRICÁVEL"}</span></div>
            <div className="ks3d-molecular-phases"><button aria-pressed={molecularPreviewMode === "selected"} onClick={() => setMolecularPreviewMode("selected")}>Objeto selecionado</button><button aria-pressed={molecularPreviewMode === "fabrication"} onClick={() => setMolecularPreviewMode("fabrication")}>Prévia da fabricação</button></div>
            <div className="ks3d-molecular-control-head"><strong>SÍNTESE NANOTECNOLÓGICA DE GEOMETRIA</strong><span>GERAÇÃO PARAMÉTRICA</span></div>
            <div className="ks3d-molecular-phases">
              <button aria-pressed={molecularRecipe === "core"} onClick={() => setMolecularRecipe("core")}>Núcleo</button>
              <button aria-pressed={molecularRecipe === "spindle"} onClick={() => setMolecularRecipe("spindle")}>Eixo</button>
              <button aria-pressed={molecularRecipe === "turbine"} onClick={() => setMolecularRecipe("turbine")}>Turbina</button>
            </div>
            <label className="ks3d-molecular-density">RESOLUÇÃO RADIAL <strong>{molecularResolution}</strong><input type="range" min="16" max="64" step="8" value={molecularResolution} onChange={(event) => setMolecularResolution(Number(event.target.value))} /></label>
            <p className="ks3d-molecular-disclaimer">O mecanismo gera uma malha 3D fechada por perfis radiais, com torção e modulação de superfície. A referência à nanotecnologia descreve o conceito de organização molecular simulada, não um processo físico real.</p>
            <div className="ks3d-molecular-actions"><button onClick={() => setMolecularPlaying(value => !value)}>{molecularPlaying ? "Pausar simulação" : "Reproduzir ciclo"}</button><button onClick={() => { setMolecularPlaying(false); setMolecularPhase(0); }}>Reiniciar</button><button onClick={fabricateMolecularObject}>Fabricar e adicionar à cena</button></div>
            <p className="ks3d-molecular-disclaimer">KS-3D · SIMULAÇÃO COMPUTACIONAL DE ORGANIZAÇÃO MOLECULAR · NÃO REPRESENTA FABRICAÇÃO FÍSICA REAL</p>
          </div>
        </div>
      </div>}

      {menuOpen && <div className="ks3d-menu-backdrop" onClick={() => setMenuOpen(false)}>
        <div className="ks3d-global-menu" role="navigation" onClick={(event) => event.stopPropagation()} aria-label="Menu da KSI">
          <div className="ks3d-menu-title"><div><Box /><strong>KSI</strong><span>KINETIC SOLUTIONS INTERFACE</span></div><button className="ks3d-icon-button" onClick={() => setMenuOpen(false)} aria-label="Fechar menu"><X /></button></div>
          <p className="ks3d-eyebrow">NAVEGAÇÃO</p>
          <Link to="/" className="ks3d-menu-link" onClick={() => setMenuOpen(false)}>Início <span>Command Center</span></Link>
          <div className="ks3d-menu-link current">KS-3D <span>Workspace atual</span></div>
          <p className="ks3d-menu-note">O menu global compartilhado da KSI ainda não existe no código desta branch. Este acesso mantém apenas os destinos atualmente disponíveis, sem simular módulos não implementados.</p>
        </div>
      </div>}
    </main>
  );
}
