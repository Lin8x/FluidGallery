; Registers FluidGallery with Windows as a viewer and an editor for the photo and video types it
; supports: "Open with", Settings > Apps > Default apps, and "Edit with FluidGallery" in the
; right-click menu. It only offers itself. Tauri's own `fileAssociations` would also make it the
; default for each type, which is for the person to choose.
;
; SHCTX is the current user, as set by the installer (installMode).

!define FG_CLASS "Software\Classes\FluidGallery"
!define FG_APP "Software\Classes\Applications\${MAINBINARYNAME}.exe"
!define FG_CAPS "${MANUPRODUCTKEY}\Capabilities"
!define FG_EXE '"$INSTDIR\${MAINBINARYNAME}.exe"'

; Extension, class, and whether the editors can open it (the rest can only be viewed).
!macro FG_EACH DO
  !insertmacro ${DO} jpg Photo 1
  !insertmacro ${DO} jpeg Photo 1
  !insertmacro ${DO} jpe Photo 1
  !insertmacro ${DO} jfif Photo 1
  !insertmacro ${DO} png Photo 1
  !insertmacro ${DO} webp Photo 1
  !insertmacro ${DO} gif Photo 0
  !insertmacro ${DO} bmp Photo 1
  !insertmacro ${DO} tif Photo 0
  !insertmacro ${DO} tiff Photo 0
  !insertmacro ${DO} heic Photo 0
  !insertmacro ${DO} heif Photo 0
  !insertmacro ${DO} hif Photo 0
  !insertmacro ${DO} avif Photo 1
  !insertmacro ${DO} jxl Photo 0
  !insertmacro ${DO} icns Photo 0
  !insertmacro ${DO} dng Photo 0
  !insertmacro ${DO} cr2 Photo 0
  !insertmacro ${DO} cr3 Photo 0
  !insertmacro ${DO} nef Photo 0
  !insertmacro ${DO} arw Photo 0
  !insertmacro ${DO} orf Photo 0
  !insertmacro ${DO} rw2 Photo 0
  !insertmacro ${DO} raf Photo 0
  !insertmacro ${DO} mp4 Video 1
  !insertmacro ${DO} m4v Video 1
  !insertmacro ${DO} mov Video 1
  !insertmacro ${DO} qt Video 1
  !insertmacro ${DO} webm Video 1
  !insertmacro ${DO} mkv Video 1
  !insertmacro ${DO} avi Video 1
  !insertmacro ${DO} 3gp Video 1
  !insertmacro ${DO} 3gpp Video 1
!macroend

!macro FG_ADD EXT CLASS EDIT
  WriteRegStr SHCTX "Software\Classes\.${EXT}\OpenWithProgids" "FluidGallery.${CLASS}" ""
  WriteRegStr SHCTX "${FG_CAPS}\FileAssociations" ".${EXT}" "FluidGallery.${CLASS}"
  WriteRegStr SHCTX "${FG_APP}\SupportedTypes" ".${EXT}" ""
  !if "${EDIT}" == "1"
    WriteRegStr SHCTX "Software\Classes\SystemFileAssociations\.${EXT}\shell\FluidGallery.Edit" "" "Edit with FluidGallery"
    WriteRegStr SHCTX "Software\Classes\SystemFileAssociations\.${EXT}\shell\FluidGallery.Edit" "Icon" '${FG_EXE},0'
    WriteRegStr SHCTX "Software\Classes\SystemFileAssociations\.${EXT}\shell\FluidGallery.Edit\command" "" '${FG_EXE} --edit "%1"'
  !endif
!macroend

!macro FG_REMOVE EXT CLASS EDIT
  DeleteRegValue SHCTX "Software\Classes\.${EXT}\OpenWithProgids" "FluidGallery.${CLASS}"
  DeleteRegKey SHCTX "Software\Classes\SystemFileAssociations\.${EXT}\shell\FluidGallery.Edit"
!macroend

!macro FG_ADD_CLASS CLASS NAME
  WriteRegStr SHCTX "${FG_CLASS}.${CLASS}" "" "${NAME}"
  WriteRegStr SHCTX "${FG_CLASS}.${CLASS}\DefaultIcon" "" '${FG_EXE},0'
  WriteRegStr SHCTX "${FG_CLASS}.${CLASS}\shell\open\command" "" '${FG_EXE} "%1"'
!macroend

; Tells Explorer that file types changed.
!macro FG_NOTIFY
  System::Call "shell32::SHChangeNotify(i 0x08000000, i 0x1000, p 0, p 0)"
!macroend

!macro NSIS_HOOK_POSTINSTALL
  !insertmacro FG_ADD_CLASS Photo "Photo"
  !insertmacro FG_ADD_CLASS Video "Video"
  WriteRegStr SHCTX "${FG_APP}" "FriendlyAppName" "${PRODUCTNAME}"
  WriteRegStr SHCTX "${FG_APP}\shell\open\command" "" '${FG_EXE} "%1"'
  WriteRegStr SHCTX "${FG_CAPS}" "ApplicationName" "${PRODUCTNAME}"
  WriteRegStr SHCTX "${FG_CAPS}" "ApplicationDescription" "A private photo and video library, viewer and editor"
  !insertmacro FG_EACH FG_ADD
  WriteRegStr SHCTX "Software\RegisteredApplications" "${PRODUCTNAME}" "${FG_CAPS}"
  !insertmacro FG_NOTIFY
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  ; An update runs the old uninstaller too, and the new version registers again.
  !insertmacro FG_EACH FG_REMOVE
  DeleteRegValue SHCTX "Software\RegisteredApplications" "${PRODUCTNAME}"
  DeleteRegKey SHCTX "${FG_CAPS}"
  DeleteRegKey SHCTX "${FG_APP}"
  DeleteRegKey SHCTX "${FG_CLASS}.Photo"
  DeleteRegKey SHCTX "${FG_CLASS}.Video"
  !insertmacro FG_NOTIFY
!macroend
