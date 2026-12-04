#!/usr/bin/env python3
"""Exercise the standalone KSIC APK's local record create/read/delete flow on an emulator."""
from __future__ import annotations

import os
import subprocess
import tempfile
import time
import xml.etree.ElementTree as ET
from pathlib import Path


def adb(*args: str) -> str:
    result = subprocess.run(["adb", *args], check=True, text=True, capture_output=True)
    return result.stdout


def hierarchy(directory: str) -> ET.Element:
    adb("shell", "uiautomator", "dump", "/sdcard/ksi-window.xml")
    destination = Path(directory) / "window.xml"
    adb("pull", "/sdcard/ksi-window.xml", str(destination))
    return ET.parse(destination).getroot()


def node_text(node: ET.Element) -> str:
    return node.attrib.get("text", "") or node.attrib.get("content-desc", "")


def find_node(root: ET.Element, text: str) -> ET.Element | None:
    return next((node for node in root.iter() if node_text(node) == text), None)


def find_node_containing(root: ET.Element, text: str) -> ET.Element | None:
    return next((node for node in root.iter() if text in node_text(node)), None)


def center(node: ET.Element) -> tuple[int, int]:
    value = node.attrib.get("bounds", "")
    left_top, right_bottom = value.strip("[]").split("][")
    x1, y1 = (int(part) for part in left_top.split(","))
    x2, y2 = (int(part) for part in right_bottom.split(","))
    return (x1 + x2) // 2, (y1 + y2) // 2


def tap(node: ET.Element) -> None:
    x, y = center(node)
    adb("shell", "input", "tap", str(x), str(y))
    time.sleep(0.5)


def main() -> None:
    with tempfile.TemporaryDirectory(prefix="ksi-native-smoke-") as directory:
        root = hierarchy(directory)
        save_button = find_node(root, "SALVAR REGISTRO")
        if save_button is None:
            print("App abriu. Esta especificação não expõe CRUD local; CRUD smoke test ignorado.")
            return

        edit_field = next((node for node in root.iter()
                           if "EditText" in node.attrib.get("class", "")), None)
        if edit_field is None:
            raise RuntimeError("Tela CRUD sem campo EditText acessível.")
        tap(edit_field)
        adb("shell", "input", "text", "KSIC_SMOKE_ITEM")
        adb("shell", "input", "keyevent", "4")
        time.sleep(0.5)
        root = hierarchy(directory)
        save_button = find_node(root, "SALVAR REGISTRO")
        if save_button is None:
            raise RuntimeError("Ação de salvar desapareceu após preencher o campo.")
        tap(save_button)

        root = hierarchy(directory)
        record_node = find_node_containing(root, "KSIC_SMOKE_ITEM")
        if record_node is None:
            raise RuntimeError("Falha ao criar/ler registro local no APK nativo.")

        # A process restart verifies that records really reached app-private
        # device storage instead of surviving only in the current screen state.
        application_id = os.environ.get("APP_ID", "com.ksi.generated")
        adb("shell", "am", "force-stop", application_id)
        adb("shell", "am", "start", "-n", f"{application_id}/com.ksi.generated.MainActivity")
        time.sleep(2)
        root = hierarchy(directory)
        if find_node_containing(root, "KSIC_SMOKE_ITEM") is None:
            raise RuntimeError("O registro não persistiu após reiniciar o processo Android.")

        record_node = find_node_containing(root, "KSIC_SMOKE_ITEM")
        # Selecting a saved row loads it into the form; saving again must update
        # the same record instead of creating a duplicate.
        tap(record_node)
        root = hierarchy(directory)
        edit_field = next((node for node in root.iter()
                           if "EditText" in node.attrib.get("class", "")), None)
        if edit_field is None:
            raise RuntimeError("Não foi possível reabrir o registro para edição.")
        tap(edit_field)
        adb("shell", "input", "keyevent", "123")
        adb("shell", "input", "keyevent", *(["67"] * 80))
        adb("shell", "input", "text", "KSIC_SMOKE_UPDATED")
        adb("shell", "input", "keyevent", "4")
        time.sleep(0.5)
        root = hierarchy(directory)
        save_button = find_node(root, "SALVAR REGISTRO")
        if save_button is None:
            raise RuntimeError("Ação de atualização não está acessível.")
        tap(save_button)

        root = hierarchy(directory)
        if find_node_containing(root, "KSIC_SMOKE_UPDATED") is None:
            raise RuntimeError("Falha ao atualizar o registro existente.")
        delete_button = find_node(root, "EXCLUIR")
        if delete_button is None:
            raise RuntimeError("Registro foi salvo, mas a ação de exclusão não apareceu.")
        tap(delete_button)

        root = hierarchy(directory)
        if find_node_containing(root, "KSIC_SMOKE_UPDATED") is not None:
            raise RuntimeError("O registro continuou visível após a exclusão.")
        if find_node(root, "Nenhum registro salvo ainda.") is None:
            raise RuntimeError("A lista não confirmou que os registros foram removidos.")
        print("KSIC native persistence/CRUD smoke test passed: create, read, process restart, update, delete.")


if __name__ == "__main__":
    main()
