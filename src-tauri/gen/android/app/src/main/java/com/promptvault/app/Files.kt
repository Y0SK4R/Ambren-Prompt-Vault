package com.promptvault.app

import android.content.Context
import android.graphics.Bitmap
import android.graphics.ImageDecoder
import android.net.Uri
import android.provider.DocumentsContract
import android.provider.DocumentsContract.Document
import java.io.File
import kotlin.math.max
import kotlin.math.roundToInt

/** Files in a folder that the user chose. Android gives an address for it, not a path. */
class Folder(private val context: Context, address: String) {
  private val tree: Uri = Uri.parse(address)
  private val files = context.contentResolver
  private val self = DocumentsContract.buildDocumentUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree))

  class Item(val at: Uri, val name: String, val size: Long)

  fun list(): List<Item> {
    val inside = DocumentsContract.buildChildDocumentsUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree))
    val found = mutableListOf<Item>()
    val columns = arrayOf(Document.COLUMN_DOCUMENT_ID, Document.COLUMN_DISPLAY_NAME, Document.COLUMN_SIZE)
    val rows = files.query(inside, columns, null, null, null) ?: throw Exception("That folder isn’t there any more.")
    rows.use {
      while (it.moveToNext()) found += Item(DocumentsContract.buildDocumentUriUsingTree(tree, it.getString(0)), it.getString(1).orEmpty(), it.getLong(2))
    }
    return found
  }

  fun put(from: File, name: String) {
    val to = list().find { it.name == name }?.at
      ?: DocumentsContract.createDocument(files, self, "application/octet-stream", name)
      ?: throw Exception("Nothing can be saved in that folder.")
    files.openOutputStream(to, "wt")!!.use { out -> from.inputStream().use { it.copyTo(out) } }
  }

  fun get(name: String, to: File) = copy(context, list().find { it.name == name }?.at ?: throw Exception("That backup isn’t there any more."), to)

  fun drop(names: List<String>) = list().filter { it.name in names }.forEach { DocumentsContract.deleteDocument(files, it.at) }

  companion object {
    fun copy(context: Context, from: Uri, to: File) {
      (context.contentResolver.openInputStream(from) ?: throw Exception("The file can’t be opened.")).use { input -> to.outputStream().use { input.copyTo(it) } }
    }
  }
}

/** A picture as plain colors, three bytes a pixel, for the reader in src-tauri/src/read.rs. */
class Colors(context: Context, from: Uri, to: File) {
  val width: Int
  val height: Int

  init {
    val picture = ImageDecoder.decodeBitmap(ImageDecoder.createSource(context.contentResolver, from)) { decoder, info, _ ->
      decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
      decoder.isMutableRequired = false
      val long = max(info.size.width, info.size.height)
      if (long > MOST) {
        val scale = MOST.toFloat() / long
        decoder.setTargetSize(max(1, (info.size.width * scale).roundToInt()), max(1, (info.size.height * scale).roundToInt()))
      }
    }
    val plain = if (picture.config == Bitmap.Config.ARGB_8888) picture else picture.copy(Bitmap.Config.ARGB_8888, false)
    width = plain.width
    height = plain.height
    val row = IntArray(width)
    val bytes = ByteArray(width * 3)
    to.outputStream().buffered(1 shl 16).use { out ->
      for (y in 0 until height) {
        plain.getPixels(row, 0, width, 0, y, width, 1)
        for (x in 0 until width) {
          // What's see-through counts as white, as on most screens.
          val c = row[x]
          val a = c ushr 24
          for (i in 0..2) bytes[x * 3 + i] = ((((c shr (16 - 8 * i)) and 255) * a + 255 * (255 - a)) / 255).toByte()
        }
        out.write(bytes)
      }
    }
  }

  companion object {
    private const val MOST = 3200
  }
}
