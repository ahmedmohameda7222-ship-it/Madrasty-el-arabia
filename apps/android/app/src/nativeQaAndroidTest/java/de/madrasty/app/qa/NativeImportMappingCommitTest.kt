package de.madrasty.app.qa

import org.junit.Test

/** The normal import editor is retired. API-only mapping/commit remains tested independently. */
class NativeImportMappingCommitTest:NativeRetiredImportWitness(){
    @Test fun uiT0606NativeImportMappingEditCommitsExactReviewedRevision()=witnessRetiredImport()
}
