import mongoose, { Schema } from 'mongoose'

/** Foto de cada laboratorio. Va aparte para que el listado de laboratorios no cargue las imágenes. */
const fotoLaboratorioSchema = new Schema(
  {
    id: { type: Number, required: true, unique: true },
    labId: { type: Number, required: true, index: true },
    content: { type: Buffer, required: true },
    createdAt: { type: Date, default: () => new Date() },
  },
  { collection: 'lab_images', versionKey: false }
)

export const FotoLaboratorio = mongoose.model('FotoLaboratorio', fotoLaboratorioSchema)
