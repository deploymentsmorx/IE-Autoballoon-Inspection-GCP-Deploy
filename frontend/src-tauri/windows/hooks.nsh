!macro NSIS_HOOK_POSTINSTALL
  CreateShortCut "$DESKTOP\AutoBalloon.lnk" "$INSTDIR\AutoBalloon.exe"
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  Delete "$DESKTOP\AutoBalloon.lnk"
!macroend
